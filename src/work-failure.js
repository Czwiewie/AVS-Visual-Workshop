const STEPS = {
    configuration:'连接与参数',
    compile:'准备提示词',
    submit:'提交生图',
    retrieve:'取回原图',
    save:'保存作品',
    cancelled:'取消等待',
    unknown:'阶段未记录'
};

// These values are the only diagnostics allowed in a stored failure card.
// The {message, url, cause, data, body, ...} of provider errors are never serialized.
const REASONS = {
    return_paused:'已受理，只读查询已暂停。可继续取回同一个任务。',
    return_failed:'已受理。请按原编号继续取回原图。',
    return_connection:'已受理。请恢复原连接与授权，然后按原编号取回。',
    save_failed:'图片已返回。请补保存或下载原图。',
    connection:'请核对当前线路、连接能力和授权。',
    parameters:'请核对参数与服务接口，再审阅原草稿。',
    rate_limited:'服务端暂时限制请求频率。',
    checkpoint:'任务进度未能保存，请保留当前页面并检查存储空间。',
    uncertain:'是否受理尚未确定，请先查服务端或作品库。',
    finished_elsewhere:'此任务已在另一页面完成，请查看作品库。',
    cancelled:'本地等待已停止。',
    failed:'操作未完成，可返回原草稿核对。'
};
const ACTIONS = {
    return_paused:'retrieve',return_failed:'retrieve',return_connection:'retrieve',save_failed:'save',
    connection:'settings',parameters:'settings',rate_limited:'draft',
    checkpoint:'draft',uncertain:'check',finished_elsewhere:'gallery',
    cancelled:'draft',failed:'draft'
};
const ROUTES = {connection:'connections',parameters:'connections',return_connection:'connections'};
const PAUSES = {
    'retry-after':'服务端要求稍后查询。请到指定时间后取回同一个任务。',
    'retry-after-unavailable':'服务端限制查询频率。当前线路未提供可读的等待时间，请稍后取回同一个任务。',
    budget:'继续等待将超过本轮时限。可再次取回同一个任务。',
    'retry-limit':'已达到本轮读取次数。可再次取回同一个任务。',
    deadline:'已达到本轮查询时限。可再次取回同一个任务。'
};
const known=(object,key)=>typeof key==='string'&&Object.hasOwn(object,key);

export function workFailure(error,{step,phase,remoteId,saveFailed=false,submissionUnknown=false}={}) {
    const status=Number(error?.status)||Number(String(error?.message??'').match(/(?:HTTP|status)\s*[:=]?\s*(\d{3})/i)?.[1])||0;
    const code=error?.code;
    let reason,stage=known(STEPS,step)?step:'unknown';
    if(saveFailed||code==='AVS_RESULT_SAVE_FAILED'){reason='save_failed';stage='save';}
    else if(code==='AVS_TASK_ALREADY_COMPLETED'){reason='finished_elsewhere';}
    else if(remoteId){
        const readStatus=Number(error?.readStatus)||status;
        reason=code==='AVS_TASK_READ_PAUSED'?'return_paused':[401,403].includes(readStatus)||code==='AVS_TASK_CONNECTION_CHANGED'?'return_connection':'return_failed';
        stage='retrieve';
    }
    else if(submissionUnknown||phase==='submitting'||code==='AVS_TASK_STATUS_UNKNOWN'){reason='uncertain';stage='submit';}
    else if(code==='AVS_CHECKPOINT_FAILED'){reason='checkpoint';stage='save';}
    else if(error?.name==='AbortError'){reason='cancelled';stage='cancelled';}
    else if([401,403,404,405].includes(status)||stage==='configuration'){reason='connection';stage='configuration';}
    else if([400,409,413,415,422].includes(status)){reason='parameters';}
    else if(status===429){reason='rate_limited';}
    else reason='failed';
    return readWorkFailure({stage,reason,retryAt:error?.retryAt,pause:error?.reason});
}

export function readWorkFailure(value) {
    if(!known(STEPS,value?.stage)||!known(REASONS,value.reason))return undefined;
    const {stage,reason,retryAt,pause}=value;
    return {stage,reason,action:ACTIONS[reason],...(ROUTES[reason]&&{route:ROUTES[reason]}),
        ...(reason==='return_paused'&&known(PAUSES,pause)&&{pause}),
        ...(reason==='return_paused'&&Number.isSafeInteger(retryAt)&&retryAt>0&&retryAt<=8640000000000000&&{retryAt})};
}

export function workFailureText(value) {
    const failure=readWorkFailure(value);
    return failure?STEPS[failure.stage]+' · '+(PAUSES[failure.pause]??REASONS[failure.reason]):'';
}
