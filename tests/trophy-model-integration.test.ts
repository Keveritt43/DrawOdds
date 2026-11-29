import test from 'node:test';
import assert from 'node:assert/strict';
import {trophyForHunt, trophyForUnit, trophyHuntEvidence, idahoV2Tier} from '../src/lib/trophyHunt';
import utahHunts from '../data/ut/hunts.json';

test('an unlisted exceptional pronghorn hunt receives Good with the same unit-map tier', () => {
  const h={state:'MT',species:'PRONGHORN',type:'CONTROLLED',weapon:'ANY',antlerClass:'EITHER',
    units:['A322'],tagCode:'322-20',oddsLastYear:2026,resAppsLast:3512,nrAppsLast:491};
  assert.equal(trophyForHunt(h),65);
  assert.equal(trophyForUnit(h,'A322').score,65);
  assert.equal(trophyForHunt({...h,oddsLastYear:2025}),50);
});

test('Utah updated named sources are recognized and unknown demand remains provisional', () => {
  const h={state:'UT',species:'DEER',type:'CONTROLLED',weapon:'ANY',antlerClass:'ANTLERED',units:['607']};
  assert.equal(trophyForHunt({...h,oddsLastYear:2026}),65);
  const unknown={...h,oddsLastYear:null};
  assert.equal(trophyForHunt(unknown),65);
  assert.equal(trophyHuntEvidence(unknown,65).provisional,true);
});

test('updated Utah evidence produces consistent hunt and unit tiers for a representative elk hunt', () => {
  const hunt = utahHunts.hunts.find(h => h.tagCode === 'EB3049');
  assert.ok(hunt);
  assert.equal(trophyForHunt(hunt), 100);
  assert.equal(trophyForUnit(hunt, hunt.units[0]).score, 100);
});

test('DWR premium buck deer permits are Elite across weapons and multiseason hunts', () => {
  for (const code of ['DB1000','DB1001','DB1002','DB1003','DB1004','DB1005','DB1006','DB1007','DB1008']) {
    const hunt=utahHunts.hunts.find(h=>h.tagCode===code);
    assert.ok(hunt,code);
    assert.equal(trophyForHunt(hunt),100,code);
    assert.equal(trophyForUnit(hunt,hunt.units[0]).score,100,code);
    assert.match(trophyHuntEvidence(hunt,100).reason,/DWR premium/);
  }
  const henry=utahHunts.hunts.find(h=>h.tagCode==='DB1003')!;
  assert.notEqual(trophyForUnit(henry,'163').score,100);
  assert.equal(trophyForHunt({...henry,antlerClass:'ANTLERLESS'}),null);
  const management=utahHunts.hunts.find(h=>h.tagCode==='DB1009')!;
  assert.notEqual(trophyForHunt(management),100);
  assert.notEqual(trophyForHunt({...henry,tagCode:'DB9999'}),100);
});

test('Idaho 1044 (Area 55) uses its v2 tier in hunt and map, and never shades Unit 57', () => {
  const h={state:'ID',species:'DEER',type:'CONTROLLED',weapon:'ANY',antlerClass:'ANTLERED',units:['55'],
    huntNumber:1044,oddsLastYear:2026,openDate:'2026-08-15',closeDate:'2026-09-24'};
  // Owner rule Nov 24: applications drive demand; 1044's 693 applications rank 6th of 108 deer, Excellent.
  assert.equal(trophyForHunt(h),80);
  assert.equal(trophyForUnit(h,'55').score,80);
  assert.equal(trophyForUnit(h,'57').score,null);
  assert.notEqual(trophyForHunt({...h,huntNumber:9999}),80);
});

test('Idaho no-quota tiers match Unit 54 hunts and exclude quota from the result', () => {
  const base={state:'ID',species:'DEER',type:'CONTROLLED',weapon:'ANY',antlerClass:'ANTLERED',oddsLastYear:2026};
  assert.equal(trophyForHunt({...base,units:['54'],huntNumber:1043,openDate:'2026-11-15',closeDate:'2026-11-30'}),100);
  assert.equal(trophyForHunt({...base,units:['54'],huntNumber:1042,openDate:'2026-10-05',closeDate:'2026-10-31'}),50,'300-tag October hunt: its own 52% mature bucks, 13 applicants per tag');
  assert.match(trophyForUnit({...base,units:['54'],huntNumber:1043},'54').reason,/Ranks 1 of 109/);
  const h={...base,units:['40'],huntNumber:1031,resAppsLast:5008,nrAppsLast:1174,openDate:'2026-11-01',closeDate:'2026-11-24',bigPct5:.7647,resOdds5:.039,nrOdds5:.024};
  // 6,182 applications for 200 tags (31 per tag) and 76% mature bucks: Excellent; draw odds still change nothing.
  assert.equal(trophyForHunt(h),80);
  assert.equal(trophyForUnit(h,'40').score,80);
  assert.equal(trophyForHunt({...h,resOdds5:.99,nrOdds5:.99}),80);
  assert.match(trophyForUnit(h,'40').reason,/Ranks \d+ of 109 Idaho controlled deer hunts/);
  assert.equal(trophyHuntEvidence(h,80).provisional,true);
  assert.match(trophyHuntEvidence(h,80).reason,/sample-adjusted antler share/);
  // Nov 29: the next draw year keeps the table tier and says it is unranked; two years on falls back.
  assert.match(idahoV2Tier({...h,oddsLastYear:2027})!.reason,/^Ranked on the 2026 draw; the 2027 draw is not ranked yet\./);
  assert.equal(idahoV2Tier({...h,oddsLastYear:2028}),null);
  assert.equal(idahoV2Tier({...h,species:'ELK'}),null);
  assert.equal(idahoV2Tier({...h,state:'CO'}),null);
});

test('Idaho trophy evidence identifies the source hunt or a neutral input',()=>{
  const deer={state:'ID',species:'DEER',type:'CONTROLLED',weapon:'ANY',antlerClass:'ANTLERED',units:['54'],huntNumber:1042,oddsLastYear:2026};
  assert.match(trophyForUnit(deer,'54').reason,/52% from this hunt's own harvest/);
  const borrow={...deer,units:['14'],huntNumber:1117};
  assert.match(trophyForUnit(borrow,'14').reason,/61\.2% from hunt 1008 in the same unit, because this hunt has no harvest/);
  const pronghorn={...deer,species:'PRONGHORN',units:['46'],huntNumber:4012};
  assert.match(trophyForUnit(pronghorn,'46').reason,/unavailable and received a neutral input/);
});


test('an Idaho hunt number with different units never inherits a v2 tier', () => {
  const h={state:'ID',species:'DEER',type:'CONTROLLED',weapon:'ANY',antlerClass:'ANTLERED',oddsLastYear:2026,huntNumber:1001,openDate:'2026-08-30',closeDate:'2026-12-01'};
  assert.equal(idahoV2Tier({...h,units:['39']}),null);
  assert.notEqual(idahoV2Tier({...h,units:['1','2','3','4','4A','5','6','7','9']}),null);
  assert.equal(idahoV2Tier({...h,units:[]}),null);
});

test('Idaho 1044 stored as Units 55+57 gets the same v2 tier as the corrected Area 55 hunt', () => {
  const raw={state:'ID',species:'DEER',type:'CONTROLLED',weapon:'ANY',antlerClass:'ANTLERED',units:['55','57'],
    huntNumber:1044,oddsLastYear:2026,openDate:'2026-08-15',closeDate:'2026-09-24'};
  assert.equal(trophyForHunt(raw),80);
  assert.equal(trophyForUnit(raw,'55').score,80);
  assert.equal(trophyForUnit(raw,'57').score,null);
});

test('Idaho table cannot award a trophy tier to antlerless or antler-limited hunts',()=>{
  const h={state:'ID',species:'DEER',type:'CONTROLLED',weapon:'ANY',antlerClass:'ANTLERED',units:['54'],
    huntNumber:1043,oddsLastYear:2026,openDate:'2026-11-15',closeDate:'2026-11-30'};
  assert.equal(trophyForHunt({...h,antlerClass:'ANTLERLESS'}),null);
  assert.equal(trophyForUnit({...h,antlerClass:'ANTLERLESS'},'54').score,null);
  assert.equal(trophyForHunt({...h,takeMethod:'2-point bucks only'}),null);
  assert.equal(trophyForUnit({...h,takeMethod:'2-point bucks only'},'54').score,null);
  assert.equal(idahoV2Tier({...h,type:'GENERAL'}),null);
});
