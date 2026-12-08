import assert from 'node:assert/strict';
import {test} from 'node:test';
import {idFirePercent} from '../src/lib/idFire';
import {classesFor, METRICS, ORANGE} from '../src/lib/mapMetrics';
import {ID_CONDITIONS_SNAPSHOT, MATURE_FIRE_YEARS} from '../src/lib/idSnapshot';
import fire from '../data/id-fire.json';

test('the 3–8-year wildfire layer uses the perimeter union and full matching unit area',()=>{
 const year=Number(ID_CONDITIONS_SNAPSHOT.slice(0,4));
 assert.equal(MATURE_FIRE_YEARS,`${Math.max(2018,year-8)}–${year-3}`);
 const values=Object.keys(fire.units).map(unit=>idFirePercent(unit,'mature'));
 assert.equal(values.length,100);
 assert.ok(values.every(value=>value!==null&&value>=0&&value<=100));
 assert.ok(values.some(value=>value===0));
 assert.equal(idFirePercent('missing','mature'),null);
 assert.equal(idFirePercent('49','mature'),100*fire.units['49'].periodAcres.mature/fire.units['49'].unitAcres);
 assert.equal(METRICS.idFireMaturePct.field('ELK',true),'idFireMaturePct');
 assert.deepEqual(classesFor('idFireMaturePct',[0,0.6,12.9]).palette,ORANGE);
});
