import {RegidiButton} from "@regidi-id/react";
import React,{useState} from "react";
import {createRoot} from "react-dom/client";
function Studio(){
 const [mail,set]=useState(false);
 const [access,show]=useState("");
 async function verify(){
  const response=await fetch("/auth/regidi/me");
  if(!response.ok)return show("Acceso denegado · "+response.status);
  const {level,sub,email}=await response.json();
  show([level,sub,email].filter(Boolean).join(" · "));
 }
 return <main><small>STUDIO</small><h1>Acceso de agentes</h1>
 <label><input type="checkbox" checked={mail} onChange={e=>set(e.target.checked)}/> Compartir correo</label>
 <RegidiButton lang="es" email={mail}/>
 <button onClick={verify}>Verificar acceso</button>
 <output>{access}</output></main>
}
createRoot(document.getElementById("root")).render(<Studio/>);
