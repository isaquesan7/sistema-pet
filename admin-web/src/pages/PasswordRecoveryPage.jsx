import {useEffect,useState} from "react";
import {Link,useLocation,useNavigate} from "react-router-dom";
import {ArrowLeft,CheckCircle2,Eye,EyeOff,KeyRound,LockKeyhole,Mail} from "lucide-react";
import BrandMark from "../components/BrandMark.jsx";
import StagingEnvironmentNotice from "../components/StagingEnvironmentNotice.jsx";
import api,{getApiErrorMessage} from "../lib/api.js";
import {clearStoredSession} from "../lib/storage.js";
import "./password-recovery.css";
const TOKEN=/^[A-Za-z0-9_-]{43}$/;

export default function PasswordRecoveryPage(){
 const location=useLocation(),navigate=useNavigate();
 // The credential is held only in memory. Strip the fragment immediately;
 // never copy it to persistence, a query parameter or analytics.
 const [token,setToken]=useState(()=>new URLSearchParams(location.hash.slice(1)).get("token")||"");
 const [state,setState]=useState(()=>location.hash&&!TOKEN.test(new URLSearchParams(location.hash.slice(1)).get("token")||"")?"invalid":TOKEN.test(token)?"reset":"request");
 const [email,setEmail]=useState(""),[password,setPassword]=useState(""),[confirmation,setConfirmation]=useState(""),[visible,setVisible]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
 useEffect(()=>{if(location.hash)navigate(location.pathname,{replace:true});},[location.hash,location.pathname,navigate]);
 const restart=()=>{setToken("");setPassword("");setConfirmation("");setMessage("");setError("");setState("request");};
 async function submit(event){
  event.preventDefault();if(busy)return;setError("");
  if(state==="reset"){
    if(password.length<12||new TextEncoder().encode(password).length>72){setError("Use pelo menos 12 caracteres e até 72 bytes.");return;}
    if(password!==confirmation){setError("As senhas não coincidem.");return;}
  }
  setBusy(true);
  try{
    if(state==="request"){
      const {data}=await api.post("/auth/recuperar-senha",{email:email.trim()});setMessage(data.message);setState("sent");
    }else if(state==="reset"){
      const {data}=await api.post("/auth/redefinir-senha",{token,novaSenha:password,confirmarSenha:confirmation});
      setToken("");setPassword("");setConfirmation("");setMessage(data.message);setState("done");
      clearStoredSession();window.dispatchEvent(new Event("petrise:unauthorized"));
    }
  }catch(e){setError(getApiErrorMessage(e,"Não foi possível concluir a recuperação."));}
  finally{setBusy(false);}
 }
 const requested=state==="sent",done=state==="done",reset=state==="reset",invalid=state==="invalid";
 return <div className="auth-page"><section className="auth-visual"><div className="auth-visual__content"><BrandMark/><div className="auth-visual__copy"><h1>Recupere seu acesso com segurança.</h1><p>Seus dados e permissões permanecem protegidos.</p></div><div className="auth-visual__footer">PointVet · Plataforma de gestão pet</div></div></section>
 <section className="auth-panel"><form className="login-card password-recovery" onSubmit={submit}><StagingEnvironmentNotice/><div className="login-card__mobile-brand"><BrandMark/></div><div className="password-recovery-icon">{requested||done?<CheckCircle2 size={26}/>:<KeyRound size={26}/>}</div>
 <div className="login-card__heading"><span>Recuperação de acesso</span><h2>{done?"Senha redefinida":requested?"Confira seu e-mail":reset?"Crie uma nova senha":invalid?"Link inválido":"Esqueceu sua senha?"}</h2><p>{done||requested?message:reset?"Digite e confirme sua nova senha. As sessões anteriores serão encerradas.":invalid?"Solicite um novo link de recuperação.":"Informe o e-mail cadastrado para receber um link seguro."}</p></div>
 {error&&<div role="alert" className="alert alert--error">{error}</div>}
 {state==="request"&&<><label className="field"><span>E-mail cadastrado</span><div className="input-with-icon"><Mail size={18}/><input type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" maxLength={254} placeholder="voce@empresa.com.br" required/></div></label><button className="primary-button primary-button--large" type="submit" disabled={busy}>{busy?"Enviando...":"Enviar link de recuperação"}</button></>}
 {reset&&<><label className="field"><span>Nova senha</span><div className="input-with-icon"><LockKeyhole size={18}/><input type={visible?"text":"password"} value={password} onChange={e=>setPassword(e.target.value)} autoComplete="new-password" required minLength={12} maxLength={72}/><button type="button" className="password-toggle" aria-label={visible?"Ocultar senhas":"Mostrar senhas"} onClick={()=>setVisible(x=>!x)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button></div><small>Use pelo menos 12 caracteres (até 72 bytes).</small></label><label className="field"><span>Confirmar nova senha</span><div className="input-with-icon"><LockKeyhole size={18}/><input type={visible?"text":"password"} value={confirmation} onChange={e=>setConfirmation(e.target.value)} autoComplete="new-password" required minLength={12} maxLength={72}/></div></label><button className="primary-button primary-button--large" type="submit" disabled={busy}>{busy?"Redefinindo...":"Redefinir senha"}</button></>}
 {requested&&<div role="status" className="password-recovery-note">O link expira em 15 minutos. Se já solicitou uma recuperação, utilize o link enviado anteriormente.</div>}
 {(requested||invalid||(reset&&error))&&<button className="secondary-button" type="button" onClick={restart} disabled={busy}>{requested?"Solicitar novamente":"Solicitar novo link"}</button>}
 <Link className={done?"primary-button primary-button--large":"password-recovery-back"} to="/login"><ArrowLeft size={17}/> Voltar ao login</Link>
 </form></section></div>;
}
