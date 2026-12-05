/** Idaho general-deer/elk scores only. No agency sync, row rebuild or schema operations. */
import { PrismaClient, Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { idahoScoreSelect } from '../src/lib/idahoScoreSelect';
import { scorePlan, type ScoreSnapshot } from '../src/lib/scorePlan';
import { seasonRules } from '../src/lib/tagSeasons';
import { scoreLand } from '../src/lib/privateLand';
const db=new PrismaClient();
const scoreKeys=['scoreQuality','scoreSuccess','scoreAccess','scoreCrowd','scoreTrophy','scoreOppRes','scoreOppNr'] as const;
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
async function read(tx:Prisma.TransactionClient) {
 const [all, inputs]=await Promise.all([
  tx.huntSummary.findMany({orderBy:{id:'asc'}}),
  tx.huntSummary.findMany({where:{state:'ID'},select:idahoScoreSelect,orderBy:{id:'asc'}}),
 ]);
 const rows:ScoreSnapshot[]=inputs.filter(r=>(r.type==='GENERAL'||r.nrTag)&&['DEER','ELK'].includes(r.species)).map(({scoreQuality,scoreSuccess,scoreAccess,scoreCrowd,scoreTrophy,scoreOppRes,scoreOppNr,tagSeasons,huntNumber,privateOnly,...input})=>({
  input:{...input,state:'ID',tagSeasons,huntNumber,privateOnly,...scoreLand({...input,state:'ID',huntNumber,privateOnly}),twoPoint:seasonRules(tagSeasons,input.species).includes('2-point bucks only'),antlerMaximum:seasonRules(tagSeasons,input.species).includes('Spike bulls only')},
  before:{scoreQuality,scoreSuccess,scoreAccess,scoreCrowd,scoreTrophy,scoreOppRes,scoreOppNr},
 }));
 const computed=scorePlan(rows);
 const incompatible=computed.rows.filter(r=>['scoreAccess','scoreCrowd','scoreTrophy'].some(k=>r.before[k as keyof typeof r.before]!==r.after[k as keyof typeof r.after]));
 if(incompatible.length) throw Error(`Unrelated score components differ for ${incompatible.length} rows; no writes. Example ${incompatible[0].id}`);
 const plan=computed.rows.map(r=>({...r,after:{...r.before,scoreQuality:r.after.scoreQuality,scoreSuccess:r.after.scoreSuccess,scoreOppRes:r.after.scoreOppRes,scoreOppNr:r.after.scoreOppNr}}));
 const idNonScore=all.filter(r=>r.state==='ID').map(r=>Object.fromEntries(Object.entries(r).filter(([k])=>!scoreKeys.includes(k as typeof scoreKeys[number]))));
 const otherStates=all.filter(r=>r.state!=='ID');
 const history:Record<string,unknown>={};
 for(const table of ['DrawOdds','ControlledHarvest','GeneralHarvest','NrDraw','NrQuota','DrawRecap','StateReport','Hunt']) {
  const identifier=Prisma.raw('"'+table+'"'); const key=Prisma.raw(table==='Hunt'?'"idfgId"':'"id"');
  history[table]=await tx.$queryRaw(Prisma.sql`SELECT count(*)::int AS n, md5(COALESCE(string_agg(md5(row_to_json(t)::text), '' ORDER BY ${key}),'')) AS digest FROM ${identifier} t`);
 }
 const fingerprints={idNonScore:hash(idNonScore),otherStates:hash(otherStates),history};
 const digest=hash({version:computed.version,inputs:computed.digest,plan,fingerprints});
 return {all,rows,plan,digest,version:computed.version,fingerprints};
}
async function main(){
 const [mode,expected]=process.argv.slice(2); if(mode!=='dry-run'&&mode!=='apply')throw Error('Use dry-run or apply <reviewed digest>');
 await db.$transaction(async tx=>{
  if(mode==='dry-run')await tx.$executeRaw`SET TRANSACTION READ ONLY`;
  const before=await read(tx); const changed=before.plan.filter(r=>JSON.stringify(r.before)!==JSON.stringify(r.after));
  console.log('GENERAL_REVIEW '+JSON.stringify({digest:before.digest,version:before.version,rows:before.rows.length,changed:changed.length,fingerprints:before.fingerprints}));
  if(mode==='dry-run'){
   const backup=gzipSync(Buffer.from(JSON.stringify({idaho:before.all.filter(r=>r.state==='ID'),rows:before.rows,plan:before.plan,digest:before.digest,version:before.version,fingerprints:before.fingerprints}))).toString('base64');
   for(let i=0;i<backup.length;i+=3000){console.log(`GENERAL_PLAN ${String(i/3000).padStart(4,'0')} ${backup.slice(i,i+3000)}`);await new Promise(r=>setTimeout(r,40));}
   console.log(`GENERAL_PLAN_END ${hash(backup)} ${backup.length}`); return;
  }
  if(!expected||expected!==before.digest)throw Error('Stale or unreviewed score plan; no writes');
  for(const row of changed){const s=row.after;const n=await tx.$executeRaw`UPDATE "HuntSummary" SET "scoreQuality"=${s.scoreQuality}, "scoreSuccess"=${s.scoreSuccess}, "scoreOppRes"=${s.scoreOppRes}, "scoreOppNr"=${s.scoreOppNr} WHERE "id"=${row.id} AND "state"='ID'`;if(n!==1)throw Error('Missing Idaho row; rolling back');}
  const after=await read(tx);
  if(JSON.stringify(before.fingerprints)!==JSON.stringify(after.fingerprints))throw Error('Non-score or other-state fields changed; rolling back');
  if(after.plan.some(r=>JSON.stringify(r.before)!==JSON.stringify(r.after)))throw Error('Updated scores do not match the current plan; rolling back');
  console.log('GENERAL_APPLIED '+JSON.stringify({updated:changed.length,verified:after.fingerprints,remaining:0}));
 },{isolationLevel:mode==='dry-run'?Prisma.TransactionIsolationLevel.RepeatableRead:Prisma.TransactionIsolationLevel.Serializable,timeout:120000});
}
main().catch(e=>{console.error('GENERAL_RELEASE_FAILED',e.message);process.exitCode=1}).finally(()=>db.$disconnect());
