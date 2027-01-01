import Skeleton from '../components/Skeleton';
import { useChat } from '../features/chat/ChatContext';
import React, { useCallback, useState } from 'react';
import { Alert, Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FS from 'expo-file-system/legacy';
import Image from '../components/AppImage';
import { getRentalRequest, respondToBookingRequest } from '../features/rentals/services/rentalService';
import { Action, Row, money, date, s } from '../features/rentals/components/RequestFlow';

function ageOf(dob) {
  if (!dob) return null;
  const birth = new Date(dob);
  const today = new Date();
  const years = today.getFullYear() - birth.getUTCFullYear();
  return years - Number(today < new Date(today.getFullYear(), birth.getUTCMonth(), birth.getUTCDate()));
}

function fields(request) {
  const r = request.renter;
  const item = request.rentalListing;
  const hours = (Date.parse(request.endDate) - Date.parse(request.startDate)) / 3600000;
  const localDay = d => Math.floor((Date.parse(d) + 19800000) / 86400000);
  const hourly = item.rentalPeriod === 'HOURLY';
  const units = hourly ? Math.ceil(hours) : localDay(request.endDate)-localDay(request.startDate)+1;
  const duration = units + (hourly ? ' hour' : ' day') + (units === 1 ? '' : 's');
  return {
    'Renter Information': {
      'Full Name':r.fullName, 'Age':ageOf(r.dateOfBirth), 'Date of Birth':r.dateOfBirth && date(r.dateOfBirth),
      'Profile Type':r.userType, ...(r.userType === 'STUDENT' && {
        University:r.university, Faculty:r.faculty, 'University ID':r.universityIdNumber,
      }), 'Contact Number':r.contactNumber, Email:r.email,
    },
    'Rental Information': {
      'Rental Item':item.title, 'Rate':money(item.rentalPrice)+' / '+item.rentalPeriod.toLowerCase(),
      'Rental Start':new Date(request.startDate).toLocaleString(), 'Rental End':new Date(request.endDate).toLocaleString(),
      Duration:duration, 'Pickup location':item.pickupLocationName,
      ...(request.pickedUpAt && { 'Pickup confirmed':new Date(request.pickedUpAt).toLocaleString() }), 'Unit':request.rentalAsset?.assetIdentifier,
      'Booking ID':request.bookingNumber, 'Booking Status':request.status, Total:money(request.totalPrice),
      'Renter message':request.requestNote || 'No additional notes',
    },
  };
}

function documentHtml(sections) {
  const escape = value => String(value ?? '—').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  return '<html><head><meta charset="utf-8"><style>body{font:15px sans-serif;color:#152442;margin:40px}h1{color:#2563eb}td{padding:6px;overflow-wrap:anywhere}td:first-child{width:165px;color:#536581}tr{break-inside:avoid}</style></head><body><h1>UniMart</h1>Rental User Details' +
    Object.entries(sections).map(([title,rows])=>'<h2>'+title+'</h2><table>'+Object.entries(rows).map(([label,value])=>
      '<tr><td>'+label+'</td><td>'+escape(value)+'</td></tr>').join('')+'</table>').join('')+
    '<p>Private information for this rental transaction only.</p></body></html>';
}

async function savePdf(html, name) {
  if (Platform.OS === 'web') { await Print.printAsync({html}); return false; }
  const {uri} = await Print.printToFileAsync({html});
  try {
    if (Platform.OS === 'android') {
      const saf = FS.StorageAccessFramework;
      const folder = await saf.requestDirectoryPermissionsAsync();
      if (!folder.granted) return false;
      const target = await saf.createFileAsync(folder.directoryUri, name, 'application/pdf');
      const encoding = FS.EncodingType.Base64;
      await FS.writeAsStringAsync(target, await FS.readAsStringAsync(uri,{encoding}), {encoding});
      return true;
    }
    await Sharing.shareAsync(uri, {mimeType:'application/pdf', UTI:'com.adobe.pdf', dialogTitle:'Save to Files'});
    return true;
  } finally {
    await FS.deleteAsync(uri,{idempotent:true}).catch(()=>{});
  }
}

export default function ProviderRequestDetails() {
  const router = useRouter();
  const { openBookingChat } = useChat();
  const {id} = useLocalSearchParams();
  const [request,setRequest] = useState(null);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [pdf,setPdf] = useState(false);
  useFocusEffect(useCallback(()=>{
    let mounted = true;
    setError('');
    setRequest(null);
    getRentalRequest(id).then(data=>{
      if (!data.isProvider) throw new Error('Only this listing’s provider can view renter details.');
      if (mounted) setRequest(data);
    }).catch(e=>{if (mounted) setError(e.message);});
    return ()=>{ mounted=false; };
  },[id]));
  const back = () => pdf ? setPdf(false) : router.canGoBack() ? router.back() : router.replace('/bookingRequests');
  const header = <View style={s.header}>
    <TouchableOpacity accessibilityLabel="Back" onPress={back}><Ionicons name="arrow-back" size={24}/></TouchableOpacity>
    <Text style={s.title}>{pdf?'User Details':'Request Details'}</Text><View style={{width:24}}/>
  </View>;
  if (!request) return <SafeAreaView style={s.page} edges={['top', 'left', 'right']}>{header}{error?<Text style={s.info}>{error}</Text>:<Skeleton kind="booking" />}</SafeAreaView>;
  const accepted = request.status === 'ACCEPTED';
  const pending = request.status === 'PENDING';
  const sections = fields(request);
  const filename = 'User_Details_'+request.bookingNumber+'.pdf';
  const returnToList = tab => router.dismissTo({pathname:'/bookingRequests',params:{direction:'received',tab,refresh:String(Date.now())}});
  const run = async operation => {
    if (busy) return;
    setBusy(true);
    try { await operation(); }
    catch(e) { Alert.alert('Unable to finish', e.message); }
    finally { setBusy(false); }
  };
  const respond = status => Alert.alert(
    status==='PICKUP'?'Confirm the renter has collected this item?':
    status==='COMPLETED'?'Confirm return and make this rental available?':status==='ACCEPTED'?'Accept this request?':'Reject this request?',
    request.rentalListing.title,
    [{text:'Cancel',style:'cancel'},{text:'Confirm',onPress:()=>run(async()=>{
      const updated = await respondToBookingRequest(id,status);
      if (status==='ACCEPTED' || status==='PICKUP') {
        setRequest(current => ({ ...current, ...updated, renter: { ...current.renter, ...updated.renter } }));
      }
      else returnToList(status);
    })}]
  );
  const exportPdf = preview => run(async()=>{
    const fresh = await getRentalRequest(id);
    if (!fresh.isProvider || fresh.status !== 'ACCEPTED') throw new Error('This booking is no longer approved.');
    const html = documentHtml(fields(fresh));
    if (preview) return Print.printAsync({html});
    if (await savePdf(html,filename)) returnToList('ACCEPTED');
  });
  return <SafeAreaView style={s.page} edges={['top', 'left', 'right']}>
    {header}
    <ScrollView contentContainerStyle={s.content}>
      <Text style={[s.info,{backgroundColor:pending?'#fff3dc':'#e4edff'}]}>{pdf?filename:request.status+'  ·  '+request.bookingNumber}</Text>
      {pdf && <Text style={s.title}>UniMart · Rental User Details</Text>}
      {Object.entries(sections).map(([title,rows],index)=><View style={s.card} key={title}>
        <View style={s.inline}>
          <Image avatar={!index} rental={!!index} source={{uri:index?request.rentalListing.primaryImageUrl:request.renter.avatar}} style={s.photo}/>
          <Text style={s.title}>{title}</Text>
        </View>
        {Object.entries(rows).map(([label,value])=><Row key={label} label={label} value={value}/>)}
      </View>)}
      <Text style={s.info}>Use these details only for this rental transaction.</Text>
      {accepted && !pdf && <View style={s.footer}><Action label="User PDF" icon="download-outline" outline onPress={()=>setPdf(true)}/></View>}
    </ScrollView>
    {pending && <View style={s.footer}>
      <Action disabled={busy} danger outline label="Reject" onPress={()=>respond('REJECTED')}/>
      <Action disabled={busy} label="Accept Request" onPress={()=>respond('ACCEPTED')}/>
    </View>}
    {accepted && <View style={s.footer}>{pdf ? <>
      <Action disabled={busy} label="View" outline icon="eye-outline" onPress={()=>exportPdf(true)}/>
      <Action disabled={busy} label="Download PDF" icon="download-outline" onPress={()=>exportPdf(false)}/>
    </>:<>
      <Action disabled={busy} label="Chat with Renter" outline icon="chatbubble-outline" onPress={()=>run(async()=>{
        const conversationId = await openBookingChat(id);
        router.push({ pathname: '/chat/[id]', params: { id: conversationId } });
      })}/>
      <Action disabled={busy} label={request.pickedUpAt ? 'Complete' : 'Pickup'} onPress={()=>respond(request.pickedUpAt ? 'COMPLETED' : 'PICKUP')}/>
    </>}</View>}
  </SafeAreaView>;
}
