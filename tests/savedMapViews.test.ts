import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_EXPLORER_VIEW, readExplorerView, writeExplorerView } from '../src/lib/idExplorerView';
import { changeSavedMapViews, MAP_VIEW_LIMIT, MAP_VIEWS_KEY, parseMapViewChange, readSavedMapViews, statewideMapHref } from '../src/lib/savedMapViews';

const first = '93b6bd31-65e3-4483-9134-cd47d45a61b1';
const second = '2c016caf-54b4-4a64-a5e8-d59484fce531';
const settings = writeExplorerView({...DEFAULT_EXPLORER_VIEW,drought:true,terrain:{...DEFAULT_EXPLORER_VIEW.terrain,steep:true}});

test('map views are state-scoped, named, and keep the settings from the explorer', () => {
 const create = parseMapViewChange({action:'create',state:'ID',name:'  Steep   ground ',settings:settings+'&unit=49'},first)!;
 const a = changeSavedMapViews([],create);
 assert.ok(a.saved&&a.views);
 assert.equal(a.saved.name,'Steep ground');
 assert.equal(a.saved.settings,settings);
 assert.equal(readExplorerView(a.saved.settings)?.terrain.steep,true);
 const same = parseMapViewChange({action:'create',state:'ID',name:'STEep ground',settings},second)!;
 assert.ok(changeSavedMapViews(a.views,same).error);
 const other = parseMapViewChange({action:'create',state:'WA',name:'STEep ground',settings},second)!;
 const b = changeSavedMapViews(a.views,other);
 assert.ok(b.views);
 assert.deepEqual(b.views.map(view=>view.state).sort(),['ID','WA']);
 assert.equal(statewideMapHref('ID',first,true),'/map?state=ID&terrain=1&view='+first+'&editView=1');
});

test('editing retains view identity, rejects a stale update and removes only the chosen view', () => {
 const a = changeSavedMapViews([],parseMapViewChange({action:'create',state:'ID',name:'Roadless',settings},first)!);
 assert.ok(a.views);
 const edit = parseMapViewChange({action:'update',id:first,version:1,state:'ID',name:'Fire and slope',settings},second);
 assert.equal(edit?.action,'update');
 const b = changeSavedMapViews(a.views,edit);
 assert.ok(b.views&&b.saved);
 assert.equal(b.saved.id,first);
 assert.equal(b.saved.version,2);
 assert.ok(changeSavedMapViews(b.views,edit).error);
 assert.equal(changeSavedMapViews(b.views,{...edit,version:2,state:'CO'}).error,'A saved view belongs to one state.');
 assert.deepEqual(changeSavedMapViews(b.views,{action:'delete',id:first,version:2}).views,[]);
});

test('stored views validate their state, name, settings and version', () => {
 assert.equal(parseMapViewChange({action:'create',state:'ZZ',name:'test',settings},first),null);
 assert.equal(parseMapViewChange({action:'create',state:'WA',name:'test',settings:'https://example.com/'},first),null);
 assert.equal(parseMapViewChange({action:'delete',id:'49',version:1},first),null);
 assert.deepEqual(readSavedMapViews({CO:{elk:3},[MAP_VIEWS_KEY]:[{id:first,name:'invalid',settings,state:'ID',version:0}]}),[]);
 const existing = Array.from({length:MAP_VIEW_LIMIT},(_,i)=>({id:String(i),name:'View '+i,state:'ID' as const,settings,version:1}));
 assert.ok(changeSavedMapViews(existing,{action:'create',id:first,state:'ID',name:'One more',settings,version:0}).error);
 assert.ok(changeSavedMapViews(existing,{action:'create',id:first,state:'CO',name:'One more',settings,version:0}).saved);
});
