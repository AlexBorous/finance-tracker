"use client";
import {useActionState} from 'react';
import {pairAndroid} from '../actions';
import {CopyButton,SubmitButton} from '../feedback';
export function Pairing(){const [state,action]=useActionState(pairAndroid,{});return <div className="panel"><h2 style={{marginTop:0}}>Pair your Android phone</h2><form action={action} className="row"><input name="name" aria-label="Phone name" placeholder="e.g. My Pixel" required maxLength={60}/><SubmitButton pendingLabel="Creating key…">Create pairing key</SubmitButton></form>{state.error&&<p role="alert">{state.error}</p>}{state.token&&<div><p>Paste this key in the Android app. It is shown only now.</p><code className="pairing-token">{state.token}</code><CopyButton text={state.token} label="Copy pairing key"/></div>}</div>;}
