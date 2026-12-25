// Session diagnostics. Only numeric counters and local labels are retained.
// Never persist request/response text, raw errors, URLs, model names or credentials.
const tasks=new Map([['illustration','插画'],['poster','海报'],['comic','漫画'],['style','画风'],
    ['edit','局部修改'],['reference-elements','参考提取'],['lettering','漫画文字'],['artist','画师串分析']]);
const count=n=>Number.isSafeInteger(n)&&n>=0?n:undefined;
function parseFailure(error){
    const s=String(error?.message||'');
    if(/已取消|中止|abort/i.test(s))return '已取消';
    if(/输出预算参数/.test(s))return '输出参数不兼容';
    if(/输出预算|输出上限|达到输出/.test(s)&&!/JSON 在/.test(s))return '输出预算用尽';
    if(/通道容量|上下文超/.test(s))return '上下文超限';
    if(/JSON 格式参数/.test(s))return '格式参数不兼容';
    if(/损坏|未完整|中断|被截断|结束标记|推理段/.test(s))return '响应损坏或未结束';
    if(/普通文字|没有返回可用正文|空响应/.test(s))return '缺少结果正文';
    if(/多份|多个结果|不唯一/.test(s))return '结果不唯一';
    if(/字符|文本.{0,5}过长|文字总量|超过读取/.test(s)){
        const label=s.match(/(景别|视角与机位|构图|视觉焦点|光线|发起者动作|接收者动作|互动道具|接触点与道具位置|动作与姿势|穿搭描述|表情|视线|文字总量|\b(?:description|moment|orientation|support|limbs|detail|visibility|state|placement|environment|background|outfit|expression|lighting|appearance|pose|scale|clearance|sizeRelation)\b)/)?.[0];
        const sizes=s.match(/(\d{1,9})\s*\/\s*(\d{1,9})\s*字符/);
        const limit=s.match(/超过\s*(\d{1,9})\s*字符/)?.[1];
        return '字段超长'+(label?' · '+label:'')+(sizes?' '+sizes[1]+'/'+sizes[2]:limit?' · 限 '+limit:'');
    }
    if(/超过 5 分钟|超时|timeout/i.test(s))return '等待超时';
    if(/双马尾/.test(s))return '插件回包异常';
    if(/拒绝|终止|未正常结束/.test(s))return '服务中止';
    if(/浏览器|网络|跨域/.test(s))return '请求未完成';
    return '';
}

export function createPromptLog(field){
    const entries=[];
    const view=()=>entries.map(e=>e.text).join('\n\n');
    function draw(){
        const box=field('promptLog'),badge=field('promptLogStatus');
        if(!box||!badge)return;
        box.value=view();
        badge.textContent=entries[0]?.state??'暂无记录';
    }
    function start(body,task,main,compact){
        const startTime=Date.now(),entry={};
        const stamp=new Date().toTimeString().slice(0,8);
        const input=body.messages.reduce((n,m)=>n+(typeof m.content==='string'?m.content.length:
            Array.isArray(m.content)?m.content.reduce((a,x)=>a+(x.type==='text'&&typeof x.text==='string'?x.text.length:0),0):0),0);
        const budget=main?'酒馆':(count(body.max_completion_tokens??body.max_tokens)??'服务商');
        const header=[stamp,tasks.get(task)||'提示词',main?'主 API':body.stream?'独立 · 流式':'独立 · 非流式',
            ...(main?[]:[body.response_format?.type==='json_object'?'JSON 模式':'文字约束']),compact?'精简':'标准'].join(' · ');
        entries.unshift(entry);if(entries.length>20)entries.pop();
        let http,output,usage,ending;
        function update(state,info={}){
            if(!entries.includes(entry))return;
            http=count(info.http)??http;output=count(info.output)??output;
            const used=count(info.usage?.completion_tokens??info.usage?.output_tokens);
            if(used!==undefined)usage=used;
            if(/^(stop|length|max_tokens|max_output_tokens|completed|end_turn|stop_sequence|tool_calls|function_call|tool_use|content_filter|safety|blocked|error|cancelled|aborted)$/i.test(String(info.reason||'')))ending=info.reason;
            entry.state=state;
            entry.text=[header,[state,http?'HTTP '+http:'',ending||'',((Date.now()-startTime)/1000).toFixed(1)+' 秒'].filter(Boolean).join(' · '),
                '输入文字 '+input+' 字符 · 输出预算 '+budget+(typeof budget==='number'?' tokens':''),
                [output!==undefined?'结果 '+output+' 字符':'',usage!==undefined?'服务端输出 '+usage+' tokens':''].filter(Boolean).join(' · ')].filter(Boolean).join('\n');
            draw();
        }
        update('等待返回');
        return update;
    }
    return {start,view,draw,clear(){entries.length=0;draw();}};
}

export async function tracePrompt(config,body,task,main,run){
    const update=config.onRequest?.startPrompt?.(body,task,main,config.visionInput==='compact')??(()=>{});
    let fallback='请求失败';
    try{
        const result=await run(info=>{
            if(info.output!==undefined)fallback='字段校验失败';
            else if(info.http)fallback='回包读取失败';
            update(info.output!==undefined?'校验中':'正在读取',info);
        });
        update('编译完成');
        return result;
    }catch(error){
        update(parseFailure(error)||fallback,{http:error?.promptHttp});
        throw error;
    }
}

