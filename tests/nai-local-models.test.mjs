import test from 'node:test';
import assert from 'node:assert/strict';
import {localImageModelChoices, MODELS} from '../src/api.js';
import {resolveNaiConnection, NAI_RELAY_MODES} from '../src/nai-relay.js';

const base='https://relay.invalid';
for(const [protocol,mode] of [['nai','auto'],...NAI_RELAY_MODES.map(mode=>['openai',mode])]){
    test(`local model selection preserves ${protocol} / ${mode}`,()=>{
        const rows=localImageModelChoices(base,protocol,mode);
        assert.deepEqual(rows.filter(row=>row.model).map(row=>row.model),MODELS);
        assert.equal(rows.at(-1).model,undefined); // manual input
        const route=(imageModel,openaiReferenceMode)=>{
            const c=resolveNaiConnection({imageProvider:'other',imageBase:base,imageProtocol:protocol,imageModel,openaiReferenceMode});
            return [c.imageBase,c.naiRelayTransport,c.naiRelayPayload];
        };
        for(const row of rows.filter(row=>row.model)){
            assert.deepEqual(route(row.model,row.mode || 'auto'),route(MODELS[0],mode));
        }
    });
}

test('automatic discovery still offers both endpoint families for a bare origin',()=>{
    const rows=localImageModelChoices(base,'openai');
    assert.deepEqual(rows.filter(row=>row.model===MODELS[0]).map(row=>row.mode),['nai-native-full','nai-json']);
});
