import { displayError } from '../services/displayError';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { pickUpload } from '../services/pickUpload';
import { API_URL } from '../config/api';
import { apiFetch } from '../services/apiFetch';
import ActionButton from '../components/ActionButton';
import { colors } from '../ui/theme';

export default function FileCapture(){
  const [busy,setBusy]=useState(false),[status,setStatus]=useState('');
  async function capture(){setBusy(true);setStatus('');try{
    const asset = await pickUpload();
    if (!asset) return;
    const { bytes, mediaType } = asset;
    const response=await apiFetch(`${API_URL}/documents/upload?filename=${encodeURIComponent(asset.name)}`,{method:'POST',headers:{'Content-Type':mediaType},body:bytes});
    const body=await response.json();if(!response.ok)throw new Error(body.error??'Upload failed. Please retry.');
    setStatus(`Saved ${asset.name} in My Notes & Files. ${mediaType.startsWith('text/')?'The text is available in the saved document.':'The file is stored. Add its text in My Notes & Files if you want LifeOS to understand its contents.'}`);
  }catch(e){setStatus(e instanceof Error?displayError(e):'Capture failed.');}finally{setBusy(false);}}
  return <View style={{gap:10}}><Text style={{color:colors.muted,lineHeight:22}}>Text, PDF, PNG, JPEG, MP3, M4A, or WAV · up to 10 MB</Text><ActionButton title={busy?'Importing…':'Choose a file'} disabled={busy} onPress={()=>void capture()}/>{status?<Text accessibilityLiveRegion="polite" style={{color:colors.muted,lineHeight:22}}>{status}</Text>:null}</View>;
}

