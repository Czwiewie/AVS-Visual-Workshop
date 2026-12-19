import {naiConnectionProtocol} from './nai-relay.js';

// Classify only. Never echo the response, address, submitted model, key or
// prompt. A failed download or a model lookup is distinct from generation.
const text=value=>typeof value==='string'?value.slice(0,1024):'';
const lookup='模型列表不可用。可手填服务商提供的型号，或使用「填入标准型号」。列表查询不能验证生图权限。';
const download='服务已返回图片链接，但下载失败。请先查服务端成图记录，确认链接有效、允许跨域直读，或请服务商直接返回图片数据。';
const model='请核对该线路开通的模型 ID 和分组权限。中转别名须按站点原样填写，4.5／5 参数格式单独选择。';
const edits='中转报错指向 /edits。请确认站点为 NAI 开通了文生图转发，按文档选择 /images/generations 或原生 /ai/generate-image，先核对任务记录。';
const cors='浏览器未能读取响应。请检查网络、最终地址及重定向，并确认服务端允许当前酒馆来源的跨域请求和 Authorization 请求头。';
const uncertain='请先核对服务端任务与扣费记录，避免重复提交。';

function modelRejected(detail){
    if(/\bmodel (?:fields?|parameters?|options?|endpoint|route)\b/.test(detail))return false;
    return /(?:unknown|unsupported|invalid|unavailable|no such) model\b/.test(detail)||
        /\bmodel\b.{0,80}\b(?:not found|does not exist|not available|not supported|unavailable|disabled)\b/.test(detail)||
        /无可用渠道|no available channel|未知模型|模型.{0,40}(?:不存在|未找到|未开通|不可用|未启用)|不支持(?:该|此)?模型/.test(detail);
}

function parameterAdvice(c){
    if(c.imageProvider==='official')return '请核对当前 NAI 型号允许的参数、画幅和参考图格式。';
    if(c.naiRelayPayload==='native-full'||c.imageProtocol==='nai-baibai')
        return '当前使用原生完整参数。请先核对站点开放的型号和画幅，再检查步数、参考图与额外参数。';
    if(c.naiRelayTransport==='native'||c.naiRelayTransport==='stream'||['nai-native','nai-native-full','nai-stream'].includes(c.openaiReferenceMode))
        return '请核对中转是否接受原生 NAI 参数、所选 4.5／5 格式及附加字段。仅支持 OpenAI 图片接口时，请确认站点要求的 JSON 包装。';
    const envelope=c.naiRelayPayload==='nai-extension'||c.openaiReferenceMode==='nai-envelope';
    return envelope?
        '当前为 nai 扩展 JSON。请核对站点是否接受 nai.parameters 和所选字段。若要求顶层 parameters，请选「NovelAI 中转参数 JSON」。':
        '请核对服务商要求的字段和 4.5／5 参数格式。顶层 parameters 使用「NovelAI 中转参数 JSON」，nai.parameters 使用「nai 扩展 JSON」。';
}

export function explainNaiFailure(error,connection){
    const c=connection??{};
    if(!error||naiConnectionProtocol(c)!=='nai')return '';
    const msg=text(error.message)||text(error);
    const code=text(error.code)||text(error.error?.code);
    if(error.name==='AbortError'||error.aborted===true||/^(?:abort_err|err_cancell?ed|prompt_review_cancelled|avs_text_stopped)$/i.test(code)||
        /^(?:已取消|用户取消|请求已取消|操作已取消|aborterror|(?:request |operation )?(?:cancell?ed|aborted)\b)/i.test(msg.trim()))return '';
    const value=error.status??error.statusCode??error.response?.status??/\bHTTP\s+(\d{3})\b/i.exec(msg)?.[1];
    const status=typeof value==='number'?value:Number(/^\d{3}$/.test(text(value))?value:0);
    const detail=(msg+' '+code).toLowerCase().replace(/[_-]/g,' ');
    const official=c.imageProvider==='official';

    if(/图片链接响应|已返回图片链接|图片链接已响应|回图链接须/.test(msg))return download;
    if(/模型列表响应|中转模型列表无法读取|没有提供模型列表|未返回兼容的模型列表/.test(msg)){
        if(status===401||status===403)return '请核对模型列表的密钥和访问权限。若站点未开放列表，可手填生图型号。';
        return lookup;
    }
    if(/\bcors\b|access control allow origin|cross origin|跨域|浏览器未取得可读取的生图接口响应/.test(detail))return cors;
    if(status===401||/invalid api key|incorrect api key|unauthorized|密钥无效|无效的令牌/.test(detail))
        return '认证失败。请核对当前生图线路的 API 密钥是否有效，密钥栏只填密钥本身，勿重复填写 Bearer。';
    if(status===403||/permission denied|forbidden|权限不足/.test(detail))
        return '访问被拒绝。请确认账户、密钥分组和模型的生图权限，并核对服务端的来源限制。';
    if(status===402||/insufficient quota|not enough anlas|余额不足|anlas 不足|额度不足/.test(detail))
        return '请检查当前生图账户的订阅、余额或可用额度。';
    if(status===429||/rate limit|too many requests|请求过于频繁|并发上限/.test(detail))
        return '请求受限。请降低并发，按服务端提示等待限流解除，并检查账户配额。';
    if(!official&&/\/edits\b|images\.edits\b|unsupported image edits?\b|不支持(?:图片|图像)编辑/.test(detail))return edits;
    if(!official&&/adapt[eo]r\b|适配器|适配失败|转发失败/.test(detail))
        return '中转适配器报错。请让服务商核对 NAI 模型映射、原生转发或兼容 JSON 包装。'+uncertain;
    if(modelRejected(detail))
        return official?'请核对当前官方账户可用的 NAI 型号及权限。':model;
    if(status===404||status===405||/endpoint not found|method not allowed|no route|路由不存在/.test(detail))
        return official?'请检查 NovelAI 官方图片接口地址及请求路径是否正确。':
            '请核对生图端点是否支持 POST，并检查路径前缀。兼容接口通常用 /images/generations，原生接口用 /ai/generate-image，流式端点另选。';
    if(status===408||error.name==='TimeoutError'||/等待服务商超过|timed? out|读取响应体时连接中断/.test(detail))
        return '请求超时或响应中断。'+uncertain;
    if(status>=500&&status<600)return '服务端或上游网关异常。'+uncertain;
    if(status===413)return '请求体过大。请核对服务端上传限制及所附参考图大小。';
    if(status===400||status===415||status===422||/unknown (?:field|parameter)|unsupported (?:field|parameter)|unrecognized (?:field|request argument)|extra inputs are not permitted|不支持的(?:参数|字段)|未知字段/.test(detail))
        return parameterAdvice(c);
    if(/failed to fetch|networkerror|network request failed|\bload failed\b/.test(detail))return cors;
    if(/(?:接口|中转)返回(?:了)?网页/.test(msg))return '接口返回了网页。请核对最终生图地址，确认站点提供 API 直连，未跳转至登录页。';
    if(/NovelAI (?:SSE )?(?:图像流|图像帧|最终帧)/.test(msg))return '未读到有效的 NAI 最终帧。请确认线路完整转发流式响应。'+uncertain;
    if(/响应没有可用的图片|生图服务返回了(?:空响应|不完整的 JSON)|Base64 图片无效/.test(msg))
        return '未读到有效图片。请确认服务商直接返回图片、ZIP、可读取的图片链接或 Base64 数据。'+uncertain;
    return '';
}
