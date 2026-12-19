import {resolveNaiConnection,assertNaiRelayConnection,naiModelFormat,NAI_MODEL_IDS} from './nai-relay.js';

// Stored only in this installation. A pre-AE14 URL alone cannot establish
// the original model, payload or whether a streaming upload was approved.
export function naiReferenceScope(input) {
    if (!input?.imageBase || input.imageProvider!=='other' || typeof input.imageModel!=='string' || !input.imageModel.trim()) return '';
    try {
        const route=resolveNaiConnection(input);
        if (route.imageProtocol!=='nai' || !naiModelFormat(route.naiModel)) return '';
        assertNaiRelayConnection(route);
        return JSON.stringify(['nai-ref-1',route.imageBase,route.imageModel.trim(),route.naiModel,
            route.naiRelayTransport,route.naiRelayPayload]);
    } catch { return ''; }
}

// Strict allowlist. Never copy the actual address, model alias, provider
// response, fields typed into the UI or content of an image request.
export function naiRelayReport(input,approval) {
    const scope=naiReferenceScope(input);
    if(!scope)return 'AVS · NAI 中转\n本地检查未通过，请核对地址、型号、接口和参数格式。';
    const route=resolveNaiConnection(input);
    const path=route.naiRelayTransport==='generations'?'/images/generations':
        (/\/ai\/generate-image(?:-stream)?$/.test(new URL(route.imageBase).pathname)?'/ai':'')+
        '/generate-image'+(route.naiRelayTransport==='stream'?'-stream':'');
    return ['AVS · NAI 中转 · 本地检查（未发请求）',
        '接口末段 '+path,
        '参数格式 '+(route.naiModel===NAI_MODEL_IDS[1]?'5 Full':'4.5 Full'),
        '型号 '+(naiModelFormat(route.imageModel)?'标准':'中转别名'),
        '包装 '+(route.naiRelayPayload==='native-full'?'原生完整参数':route.naiRelayPayload==='nai-extension'?'nai.parameters':'parameters'),
        '原图授权 '+(approval===scope?'已确认':'未确认')].join('\n');
}
