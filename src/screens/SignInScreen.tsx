import { displayError } from '../services/displayError';
import { useState } from 'react';
import { Image, Pressable, StatusBar, View, Text, TextInput, StyleSheet } from 'react-native';
import ActionButton from '../components/ActionButton';
import { colors, input } from '../ui/theme';
import { API_URL } from '../config/api';
import { saveTokens, type Tokens } from '../services/authStorage';
import ScreenScroll from '../components/ScreenScroll';
import { request } from '../services/request';
import eye from '../../assets/eye.png';
import eyeOff from '../../assets/eye-off.png';
import LifeOSLogo from '../components/LifeOSLogo';

export default function SignInScreen({onSignedIn}:{onSignedIn:()=>void}) {
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[register,setRegister]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function submit(){setBusy(true);setError('');try{
    const response=await request(`${API_URL}/auth/${register?'register':'login'}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:email.trim(),password})});
    if (!response.ok) {
      const failure = await response.json().catch(() => null);
      const fallback = register ? 'Couldn’t create your account. Please try again.' : 'Couldn’t sign you in. Please try again.';
      const message = response.status === 401 ? 'Email or password is incorrect.'
        : response.status < 500 && typeof failure?.error === 'string' ? failure.error : fallback;
      throw Object.assign(new Error(message), {status: response.status});
    }
    const body = await response.json();
    if (!body?.accessToken || !body?.refreshToken || !body?.user?.id)
      throw new Error('Couldn’t open your session. Please try signing in again.');
    await saveTokens(body as Tokens);setPassword('');onSignedIn();
  }catch(e){setError(e instanceof Error?displayError(e):'Unable to connect.');}finally{setBusy(false);}}
  return <ScreenScroll contentContainerStyle={styles.page}><StatusBar barStyle="dark-content"/><View style={styles.form}><View style={{flexDirection:'row',alignItems:'center',gap:8}}><LifeOSLogo size={48}/><Text style={styles.brand}>LIFEOS</Text></View><Text style={styles.title}>{register?'Create your space':'Welcome back'}</Text><Text style={styles.subtitle}>A clearer view of your work, knowledge, and next steps.</Text>
    {globalThis.lifeosPersonal?<Text style={styles.subtitle}>This account lives only on this phone. First time here? Create an account. Your previous server login and records won’t transfer. {globalThis.lifeosBundledKey?'Gemini is already configured.':'Set up Gemini in Me.'}</Text>:null}
    <TextInput accessibilityLabel="Email" autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder="Email" value={email} onChangeText={setEmail} style={input}/>
    <View>
      <TextInput accessibilityLabel="Password" secureTextEntry={!passwordVisible} autoCapitalize="none" autoCorrect={false} autoComplete={register?'new-password':'current-password'} placeholder={register?'Password · at least 12 characters':'Password'} value={password} onChangeText={setPassword} style={[input,{paddingRight:52}]}/>
      <Pressable accessibilityRole="button" accessibilityLabel={passwordVisible?'Hide password':'Show password'} onPress={()=>setPasswordVisible(visible=>!visible)} style={styles.eyeButton}>
        <Image accessible={false} source={passwordVisible ? eyeOff : eye} resizeMode="contain" style={styles.eyeIcon}/>
      </Pressable>
    </View>
    {error?<Text accessibilityRole="alert" style={{color:colors.danger}}>{error}</Text>:null}
    <ActionButton title={busy?'Connecting…':register?'Create account':'Sign in'} variant="primary" disabled={busy||!email||!password} onPress={()=>void submit()}/>
    <ActionButton title={register?'I already have an account':'Create an account'} disabled={busy} onPress={()=>{setRegister(!register);setPasswordVisible(false);setError('');}}/>
  </View></ScreenScroll>;
}
const styles=StyleSheet.create({
  eyeButton:{position:'absolute',right:2,top:0,bottom:0,width:48,alignItems:'center',justifyContent:'center'},
  eyeIcon:{width:24,height:24},
  page:{flexGrow:1,justifyContent:'center',alignItems:'center',padding:24,backgroundColor:colors.paper},form:{width:'100%',maxWidth:440,gap:16},brand:{fontSize:13,fontWeight:'700',letterSpacing:4,color:colors.green},title:{fontSize:34,fontWeight:'700',color:colors.ink},subtitle:{fontSize:16,lineHeight:24,color:colors.muted,marginBottom:16}});

