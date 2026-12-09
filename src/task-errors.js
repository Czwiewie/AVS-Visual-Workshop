/** Error guidance. Only reading existing task status may be retried automatically. */
export function classifyTaskError(error,{submitted=false,remoteId,operation='generate'}={}) {
    const message=String(error?.message||''),status=Number(error?.status)||Number(message.match(/(?:HTTP|status)\s*[:=]?\s*(\d{3})/i)?.[1])||0;
    const saved=error?.code==='AVS_RESULT_SAVE_FAILED';
    if(saved)return {kind:'save',action:'retry-save',automatic:false,submissionUnknown:false,message:'图片已画好，重试保存或下载原图。'};
    if(remoteId||error?.comfyTask)return {kind:'accepted',action:'retrieve',automatic:operation==='read',submissionUnknown:false,message:'原任务已经受理，继续取回原图。'};
    if([400,401,403,404,405,409,413,415,422].includes(status))return {kind:'configuration',action:'edit',automatic:false,submissionUnknown:false,submissionRejected:true,message:'这次请求没有通过，请按错误说明修改连接或参数。'};
    if(status===429)return {kind:'rate-limit',action:'wait',automatic:operation==='read',submissionUnknown:false,submissionRejected:true,message:'服务商暂时限制请求频率，稍后再试。'};
    if(error?.name==='AbortError')return {kind:'cancelled',action:'check-status',automatic:false,submissionUnknown:submitted,message:submitted?'已停止等待，请先检查原任务是否完成。':'已取消，本次未提交。'};
    if(submitted||error?.submissionUnknown||error?.comfySubmissionUnknown)return {kind:'unknown',action:'check-status',automatic:false,submissionUnknown:true,message:'是否受理还不明确，先查结果；另画一张需要重新确认。'};
    return {kind:'failed',action:'retry',automatic:operation==='read'&&[408,500,502,503,504].includes(status),submissionUnknown:false,message:'这一步没有完成，原来的内容仍然保留。'};
}

export function taskBackoff(attempt,{retryAfter,maxMs=15000}={}) {
    const explicit=typeof retryAfter==='number'?retryAfter*1000:typeof retryAfter==='string'&&/^\d+(?:\.\d+)?$/.test(retryAfter)?Number(retryAfter)*1000:NaN;
    return Math.max(0,Math.min(maxMs,Number.isFinite(explicit)?explicit:500*2**Math.min(6,Math.max(0,Math.floor(Number(attempt)||0)))));
}
