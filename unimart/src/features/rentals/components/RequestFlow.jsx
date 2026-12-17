import BottomNav from '../../../components/BottomNav';
import React, { useState } from 'react';
import { Modal, View, Text, TextInput, ScrollView, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Image from '../../../components/AppImage';

export const money = n => 'LKR ' + Number(n).toLocaleString('en-US');
export const date = value => new Date(value).toLocaleDateString('en-US', { month:'short', day:'numeric', year:'numeric' });

export function Action({ label, onPress, outline, danger, disabled, icon }) {
  const color = danger ? '#dc2626' : '#2563eb';
  return <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={[s.button,{borderColor:color,backgroundColor:outline?'white':color,opacity:disabled?0.5:1}]}>
    {icon && <Ionicons name={icon} size={18} color={outline?color:'white'} />}
    <Text style={{fontWeight:'700',textAlign:'center',flexShrink:1,color:outline?color:'white'}}>{label}</Text>
  </TouchableOpacity>;
}

export function Row({label,value}) {
  return <View style={s.row}><Text style={s.label}>{label}</Text><Text selectable style={s.value}>{String(value ?? '—')}</Text></View>;
}

export function RequestFlow({visible, providerRenter, booking, rental, duration, dates, total, policy, busy, onClose, onSubmit, router}) {
  const [note,setNote] = useState('');
  const [agreed,setAgreed] = useState(false);
  const provider = rental.provider || {};
  const name = provider.displayName || 'the provider';
  const listing = booking?.rentalListing;
  const go = path => { onClose(); router.replace(path); };
  return <Modal visible={visible} animationType="slide" onRequestClose={busy ? () => {} : onClose}>
    <SafeAreaView style={s.page} edges={['top', 'left', 'right']}>
      {!booking && <View style={s.header}>
        <TouchableOpacity disabled={busy} onPress={onClose}><Ionicons name="arrow-back" size={25}/></TouchableOpacity>
        <Text style={s.title}>Confirm Request</Text><View style={{width:25}}/>
      </View>}
      <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':'height'}>
        <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
          {booking ? <>
            <Ionicons style={{alignSelf:'center'}} name="checkmark-circle" color="#10b981" size={88}/>
            <Text style={{...s.title,fontSize:30,textAlign:'center'}}>Request Sent!</Text>
            <Text style={{...s.label,textAlign:'center'}}>Your rental request has been submitted to {name}.</Text>
            <View style={s.card}>
              <Row label="Booking ID" value={'#'+booking.bookingNumber}/>
              <Row label="Status" value="Pending"/>
              <Row label="Submitted" value={new Date(booking.createdAt).toLocaleString()}/>
            </View>
            <View style={[s.card,s.inline]}>
              {listing?.primaryImageUrl && <Image rental source={{uri:listing.primaryImageUrl}} style={s.photo}/>}
              <View style={{flex:1,gap:6}}><Text style={s.title}>{listing?.title}</Text>
              <Text>{date(booking.startDate)} – {date(booking.endDate)}</Text><Text>{money(booking.totalPrice)}</Text></View>
            </View>
            <Text style={s.info}>The provider will review your request. We’ll notify you when they accept or reject it.</Text>
          </> : <>
            <View style={s.row}>{['Dates','Profile','Confirm'].map((label,i)=><View key={label} style={{alignItems:'center',gap:5}}>
              <Ionicons name={i===2?'ellipse-outline':'checkmark-circle'} size={34} color="#2563eb"/><Text>{label}</Text>
            </View>)}</View>
            <Text style={s.title}>{rental.title}</Text>
            <View style={s.card}>
              <Row label="Rental dates" value={dates}/><Row label="Duration" value={duration}/>
              <Row label="Rate" value={money(rental.rentalPrice)+' · '+String(rental.rentalPeriod || 'DAILY').toLowerCase()}/>
              <Row label="Total Price" value={money(total)}/>
            </View>
            <View style={[s.card,s.inline]}>
              <Image avatar source={{uri:provider.avatar || provider.profilePictureUrl || provider.user?.userProfile?.profilePictureUrl}} style={s.photo}/>
              <View style={{flex:1}}><Text style={s.title}>{name}</Text><Text>{Number(provider.totalReviews)?'★ '+Number(provider.overallRating).toFixed(1):'No reviews'}</Text></View>
            </View>
            <Text style={s.title}>Additional Notes (Optional)</Text>
            <TextInput style={[s.card,{minHeight:112,textAlignVertical:'top'}]} value={note} onChangeText={setNote} maxLength={200} multiline placeholder="Any specific requirements or questions for the provider?"/>
            <Text style={{textAlign:'right'}}>{note.length}/200</Text>
            <Text style={s.info}>Your profile and contact details will be shared with this provider for the rental. Once approved, the provider can save a PDF of these details.</Text>
            <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{checked:agreed}} style={s.inline} onPress={()=>setAgreed(!agreed)}>
              <Ionicons name={agreed?'checkbox':'square-outline'} size={25} color="#2563eb"/>
              <Text style={{flex:1}}>I agree to the {policy} and deposit terms.</Text>
            </TouchableOpacity>
          </>}
        </ScrollView>
        <View style={s.footer}>{booking ? <>
          <Action label="View Booking" outline onPress={()=>go(providerRenter
            ? { pathname: '/bookingRequests', params: { direction: 'sent', sentTab: 'PENDING' } }
            : { pathname: '/myRentalRequests', params: { tab: 'PENDING' } })}/>
          <Action label="Back to Home" onPress={()=>go('/home')}/>
        </> : <Action label={busy?'Submitting…':'Submit Request'} disabled={busy||!agreed} onPress={()=>onSubmit(note.trim())}/>}</View>
      </KeyboardAvoidingView>
      <BottomNav activeTab="rentals" setActiveTab={onClose} />
    </SafeAreaView>
  </Modal>;
}

export const s = StyleSheet.create({
  page:{flex:1,backgroundColor:'#f8fafc'},
  header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',padding:18,backgroundColor:'white',borderBottomWidth:1,borderColor:'#e2e8f0'},
  title:{fontSize:19,fontWeight:'700',color:'#0f172a'},
  content:{padding:20,gap:17,paddingBottom:36},
  card:{padding:16,borderWidth:1,borderColor:'#dbe3ef',borderRadius:10,backgroundColor:'white',gap:12},
  inline:{flexDirection:'row',alignItems:'center',gap:10},
  row:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:10},
  label:{fontSize:16,color:'#64748b',flexShrink:1},
  value:{fontSize:16,color:'#0f172a',flex:1,textAlign:'right',fontWeight:'500'},
  info:{backgroundColor:'#e4edff',borderRadius:8,padding:16,color:'#1e3a70',lineHeight:22},
  photo:{width:54,height:54,borderRadius:10},
  footer:{padding:14,flexDirection:'row',gap:10,backgroundColor:'white',borderTopWidth:1,borderColor:'#e2e8f0'},
  button:{flex:1,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:6,minHeight:50,padding:8,borderWidth:1,borderRadius:7},
});
