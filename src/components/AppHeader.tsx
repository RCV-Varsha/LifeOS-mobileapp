import {useState} from 'react';
import {Image,Modal,Pressable,ScrollView,StyleSheet,Text,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import type {WorkspaceArea} from '../screens/WorkspaceScreen';
import ActionButton from './ActionButton';
import {colors} from '../ui/theme';
import wordmarkSource from '../../assets/lifeos-wordmark.png';

type Props={onRefresh?:()=>void;onNavigate:(area:WorkspaceArea)=>void;onDay:()=>void;onGoals:()=>void;onProfile:()=>void;onSignOut:()=>void};
export default function AppHeader({onRefresh,onNavigate,onDay,onGoals,onProfile,onSignOut}:Props){
  const [open,setOpen]=useState(false);
  function choose(action:()=>void){setOpen(false);action();}
  const link = (area: WorkspaceArea, title: string, detail: string) =>
    ({title, detail, action: () => onNavigate(area)});
  const groups = [
    {title:'Today', items:[
      {title:'My day',detail:'View your day, adjust your plan or review today',action:onDay},
      link('workspace','My Tasks','All tasks, projects and subtasks'),
      link('planner','My Schedule','Calendar, appointments and planning'),
      link('intelligence','Needs attention','Overdue or blocked tasks'),
    ]},
    {title:'Help and notes', items:[
      link('assistant','Ask LifeOS','Ask a question or plan a task'),
      link('actions','Suggested changes','Review changes before applying them'),
      link('knowledge','My Notes & Files','Read and edit saved information'),
      link('search','Search','Find saved information'),
      link('graph','Connections','Links between notes and tasks'),
    ]},
    {title:'Goals', items:[
      {title:'My goals',detail:'See your goals and next steps',action:onGoals},
      link('analytics','My progress','Completed tasks and time estimates'),
    ]},
    {title:'Me', items:[
      {title:'My profile',detail:'Personal details and preferences',action:onProfile},
      link('memory','Memories from notes','Review what you saved from your notes'),
      link('notifications','Notifications','Updates about your tasks and plans'),
      link('settings','Data & privacy','Activity history, export and account controls'),
    ]},
  ];
  return <><SafeAreaView edges={['top','left','right']} style={s.safe}><View style={s.bar}><View style={s.brand}><Image source={wordmarkSource}accessibilityLabel="LifeOS" accessible resizeMode="contain" style={s.logo}/></View><View style={s.actions}><Pressable accessibilityRole="button" onPress={()=>onNavigate('capture')} style={s.button}><Text style={s.capture}>＋ Quick add</Text></Pressable>{onRefresh&&<ActionButton icon="refresh" title="Refresh" onPress={onRefresh}/>}<ActionButton icon="menu" title="Open navigation menu" accessibilityState={{expanded:open}} onPress={()=>setOpen(true)}/></View></View></SafeAreaView>
    <Modal visible={open} animationType="slide" onRequestClose={()=>setOpen(false)}><SafeAreaView style={s.modal}><View style={s.modalHeader}><Text style={s.title}>Explore LifeOS</Text><ActionButton icon="close" title="Close" onPress={()=>setOpen(false)}/></View><ScrollView contentContainerStyle={s.content}>{groups.map(group=><View key={group.title} style={s.group}><Text style={s.groupTitle}>{group.title}</Text><View style={s.card}>{group.items.map((item,index)=><Pressable key={item.title} accessibilityRole="button" onPress={()=>choose(item.action)} style={({pressed})=>[s.item,index>0&&s.divider,pressed&&{backgroundColor:colors.greenSoft}]}><View style={{flex:1,gap:3}}><Text style={s.itemTitle}>{item.title}</Text><Text style={s.detail}>{item.detail}</Text></View><Text style={s.arrow}>›</Text></Pressable>)}</View></View>)}<ActionButton title="Sign out" onPress={()=>choose(onSignOut)}/></ScrollView></SafeAreaView></Modal>
  </>;
}
const s=StyleSheet.create({safe:{backgroundColor:colors.paperRaised},bar:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingHorizontal:12,paddingVertical:6,borderBottomWidth:1,borderBottomColor:colors.line},brand:{width:92,height:32,overflow:'hidden',flexShrink:1},logo:{position:'absolute',width:126,height:42,left:-15,top:-5},actions:{flexDirection:'row',alignItems:'center',gap:2},button:{minHeight:40,justifyContent:'center',paddingHorizontal:11,borderRadius:20,backgroundColor:colors.greenSoft},capture:{fontSize:14,fontWeight:'600',color:colors.green},modal:{flex:1,backgroundColor:colors.paper},modalHeader:{padding:20,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},title:{fontSize:23,fontWeight:'700',color:colors.ink,flexShrink:1},content:{padding:20,paddingTop:0,gap:24,paddingBottom:32},group:{gap:10},groupTitle:{fontSize:12,fontWeight:'700',letterSpacing:1,color:colors.green},card:{borderRadius:16,borderWidth:1,borderColor:colors.line,backgroundColor:colors.paperRaised,overflow:'hidden'},item:{padding:14,flexDirection:'row',alignItems:'center',gap:14,minHeight:64},divider:{borderTopWidth:1,borderTopColor:colors.line},itemTitle:{fontSize:15,fontWeight:'600',color:colors.ink},detail:{fontSize:12,lineHeight:18,color:colors.muted},arrow:{fontSize:24,color:colors.green}});
