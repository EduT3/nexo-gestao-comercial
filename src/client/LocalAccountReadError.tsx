export function isGuardReadLocked(message:string) {
 return message==='Consulta protegida pelo NEXO Guard.' || /^Autoriza.ão cancelada\.$/u.test(message);
}

export function LocalAccountReadError({message,disabled,onRetry}:{message:string;disabled:boolean;onRetry():void}) {
 return <div role="alert"><p>{message}</p><button type="button" className="button secondary" disabled={disabled} onClick={onRetry}>{isGuardReadLocked(message)?'Consultar com PIN':'Tentar novamente'}</button></div>;
}
