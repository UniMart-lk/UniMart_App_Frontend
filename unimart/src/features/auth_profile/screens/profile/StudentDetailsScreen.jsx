import { getCachedUser } from '../../../../services/storage';
import VerificationDocument, { verificationReference } from '../../../../components/VerificationDocument';
import { avatarUri } from '../../../../services/photoCache';
import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Modal,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import authService from '../../../../services/authService';
import AppImage from '../../../../components/AppImage';
import {
  SRI_LANKAN_UNIVERSITIES,
  getFacultiesForUniversity,
} from '../../../../constants/sriLankanUniversities';

// All 8 Sabaragamuwa University Faculties and their Departments
export const UNIVERSITY_FACULTIES = {
  'Faculty of Agricultural Sciences': [
    'Agribusiness Management',
    'Export Agriculture',
    'Livestock Production',
  ],
  'Faculty of Applied Sciences': [
    'Food Science and Technology',
    'Natural Resources',
    'Physical Sciences and Technology',
    'Sport Sciences and Physical Education',
  ],
  'Faculty of Computing': [
    'Computing and Information Systems',
    'Data Science',
    'Software Engineering',
  ],
  'Faculty of Management Studies': [
    'Accountancy and Finance',
    'Business Management',
    'Marketing Management',
    'Tourism Management',
  ],
  'Faculty of Geomatics': [
    'Surveying and Geodesy',
    'Remote Sensing and GIS',
  ],
  'Faculty of Social Sciences and Languages': [
    'Economics and Statistics',
    'English Language Teaching',
    'Geography and Environmental Management',
    'Languages',
    'Social Sciences',
    'Information Technology',
  ],
  'Faculty of Technology': [
    'Biosystems Technology',
    'Engineering Technology',
  ],
  'Faculty of Medicine': [
    'Anatomy',
    'Biochemistry',
    'Community Medicine',
    'Forensic Medicine and Toxicology',
    'Medicine',
    'Microbiology',
    'Obstetrics and Gynaecology',
    'Paediatrics',
    'Parasitology',
    'Pathology',
    'Pharmacology',
    'Physiology',
    'Primary Care and Family Medicine',
    'Psychiatry',
    'Surgery',
  ],
};

/**
 * Automatically parses university email to extract:
 * Intake / batch code (e.g., 22 -> 2022/2023, displayed as 22/23)
 * Faculty (e.g., c -> Faculty of Computing)
 * Programme / Department (e.g., se -> Software Engineering)
 * Student numeric identifier (e.g., 0373)
 * Registration number (e.g., 22CSE0373)
 * Domain match (ms.sab.ac.lk -> Sabaragamuwa University of Sri Lanka)
 */
export function parseUniversityEmail(email) {
  if (!email || typeof email !== 'string') {
    return {
      university: 'Sabaragamuwa University of Sri Lanka',
      faculty: 'Faculty of Computing',
      department: 'Software Engineering',
      intakeBatch: '22/23',
      intakeFull: '2022/2023',
      studentId: '0373',
      regNumber: '22CSE0373',
      domain: 'ms.sab.ac.lk',
      isMatched: false,
    };
  }

  const clean = email.toLowerCase().trim();
  const [localPart, domainPart] = clean.split('@');

  // Regex pattern: 2 digits intake + letters for faculty & dept + 3 to 5 digits student ID
  // e.g. "22cse0373" => ["22cse0373", "22", "cse", "0373"]
  const regex = /^([0-9]{2})([a-z]+?)([0-9]{3,5})$/;
  const match = (localPart || '').match(regex);

  if (match) {
    const intakeCode = match[1]; // "22"
    const codePart = match[2]; // "cse"
    const studentId = match[3]; // "0373"

    const startYear = 2000 + parseInt(intakeCode, 10);
    const endYear = startYear + 1;
    const intakeBatch = `${intakeCode}/${String(endYear).slice(-2)}`; // "22/23"
    const intakeFull = `${startYear}/${endYear}`; // "2022/2023"

    let faculty = 'Faculty of Computing';
    let department = 'Software Engineering';

    // Faculty 1: Computing ('c')
    if (codePart.startsWith('c')) {
      faculty = 'Faculty of Computing';
      if (codePart.includes('se')) {
        department = 'Software Engineering';
      } else if (codePart.includes('ds')) {
        department = 'Data Science';
      } else {
        department = 'Computing and Information Systems';
      }
    }
    // Faculty 2: Agricultural Sciences ('ag' or 'a')
    else if (codePart.startsWith('ag') || codePart.startsWith('a')) {
      faculty = 'Faculty of Agricultural Sciences';
      if (codePart.includes('abm') || codePart.includes('ab')) {
        department = 'Agribusiness Management';
      } else if (codePart.includes('lp')) {
        department = 'Livestock Production';
      } else {
        department = 'Export Agriculture';
      }
    }
    // Faculty 3: Applied Sciences ('ap', 'app', 's')
    else if (codePart.startsWith('ap') || codePart.startsWith('app') || codePart.startsWith('s')) {
      faculty = 'Faculty of Applied Sciences';
      if (codePart.includes('fst')) {
        department = 'Food Science and Technology';
      } else if (codePart.includes('nr')) {
        department = 'Natural Resources';
      } else if (codePart.includes('spe') || codePart.includes('pe')) {
        department = 'Sport Sciences and Physical Education';
      } else {
        department = 'Physical Sciences and Technology';
      }
    }
    // Faculty 4: Management Studies ('m', 'ms')
    else if (codePart.startsWith('m') || codePart.startsWith('ms')) {
      faculty = 'Faculty of Management Studies';
      if (codePart.includes('af') || codePart.includes('acc')) {
        department = 'Accountancy and Finance';
      } else if (codePart.includes('mm') || codePart.includes('mkt')) {
        department = 'Marketing Management';
      } else if (codePart.includes('tm') || codePart.includes('tour')) {
        department = 'Tourism Management';
      } else {
        department = 'Business Management';
      }
    }
    // Faculty 5: Geomatics ('geo', 'g')
    else if (codePart.startsWith('geo') || codePart.startsWith('g')) {
      faculty = 'Faculty of Geomatics';
      if (codePart.includes('rs') || codePart.includes('gis')) {
        department = 'Remote Sensing and GIS';
      } else {
        department = 'Surveying and Geodesy';
      }
    }
    // Faculty 6: Social Sciences and Languages ('ssl', 'ss', 'sl')
    else if (codePart.startsWith('ssl') || codePart.startsWith('ss') || codePart.startsWith('sl')) {
      faculty = 'Faculty of Social Sciences and Languages';
      if (codePart.includes('es')) {
        department = 'Economics and Statistics';
      } else if (codePart.includes('elt')) {
        department = 'English Language Teaching';
      } else if (codePart.includes('geo') || codePart.includes('env')) {
        department = 'Geography and Environmental Management';
      } else if (codePart.includes('lang')) {
        department = 'Languages';
      } else if (codePart.includes('it')) {
        department = 'Information Technology';
      } else {
        department = 'Social Sciences';
      }
    }
    // Faculty 7: Technology ('t', 'tech')
    else if (codePart.startsWith('t') || codePart.startsWith('tech')) {
      faculty = 'Faculty of Technology';
      if (codePart.includes('bst') || codePart.includes('bio')) {
        department = 'Biosystems Technology';
      } else {
        department = 'Engineering Technology';
      }
    }
    // Faculty 8: Medicine ('med', 'md')
    else if (codePart.startsWith('med') || codePart.startsWith('md')) {
      faculty = 'Faculty of Medicine';
      department = 'Medicine';
    }

    const regNumber = `${intakeCode}${codePart.toUpperCase()}${studentId}`;

    return {
      university: 'Sabaragamuwa University of Sri Lanka',
      faculty,
      department,
      intakeBatch,
      intakeFull,
      studentId,
      regNumber,
      domain: domainPart || 'ms.sab.ac.lk',
      isMatched: true,
    };
  }

  // Default table example from requirements
  return {
    university: 'Sabaragamuwa University of Sri Lanka',
    faculty: 'Faculty of Computing',
    department: 'Software Engineering',
    intakeBatch: '22/23',
    intakeFull: '2022/2023',
    studentId: '0373',
    regNumber: '22CSE0373',
    domain: domainPart || 'ms.sab.ac.lk',
    isMatched: false,
  };
}

/**
 * Returns true if the email address belongs to a university / campus domain
 * or matches a university student ID email pattern (e.g., 22cse0373@ms.sab.ac.lk).
 */
export function isUniversityEmail(email) {
  if (!email || typeof email !== 'string') return false;
  const clean = email.toLowerCase().trim();
  const domain = clean.split('@')[1] || '';
  if (
    domain.endsWith('.ac.lk') ||
    domain.endsWith('.edu') ||
    domain.includes('university') ||
    domain.includes('campus') ||
    domain.includes('student')
  ) {
    return true;
  }
  return parseUniversityEmail(clean).isMatched;
}

export default function StudentDetailsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { rentalReturn } = useLocalSearchParams();

  // User credentials & identity
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('amaya@student.demo.example');
  const [contactNumber, setContactNumber] = useState('+94 77 234 5678');
  const [profileType, setProfileType] = useState('Student provider');
  const [profilePhotoUrl, setProfilePhotoUrl] = useState(() => avatarUri(getCachedUser()));
  const [savedDocument, setSavedDocument] = useState(() => verificationReference(getCachedUser()));

  // Student Buyer / Student Provider university fields
  const [selectedUniversity, setSelectedUniversity] = useState('');
  const [selectedFaculty, setSelectedFaculty] = useState('');
  const [studentRegNumber, setStudentRegNumber] = useState('');
  const [pickerModal, setPickerModal] = useState(null); // null | 'university' | 'faculty'

  // Normal Buyer fields (non-university email)
  const [nicNumber, setNicNumber] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');

  // Provider specific fields (Amaya's Campus Essentials)
  const [providerDisplayName, setProviderDisplayName] = useState("Amaya's Campus Essentials");
  const [serviceArea, setServiceArea] = useState('Belihuloya');
  const [aboutService, setAboutService] = useState('Study essentials and affordable rentals for students.');

  const [selectedEvidence, setSelectedEvidence] = useState(null);
  const [studentEvidenceFile, setStudentEvidenceFile] = useState(null);

  // Profile completion & admin verification status
  const [isProfileCompleted, setIsProfileCompleted] = useState(false);
  const [providerVerificationStatus, setProviderVerificationStatus] = useState('PENDING');

  // Loading & Modal states
  const [saving, setSaving] = useState(false);
  const [isUploadingProfilePhoto, setIsUploadingProfilePhoto] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);

  // Profile Type flags
  const isExternalProvider = profileType === 'External provider' || profileType === 'EXTERNAL_PROVIDER';
  const isStudentProvider = profileType === 'Student provider' || profileType === 'STUDENT_PROVIDER';
  const isProvider = isExternalProvider || isStudentProvider;

  // Automatically computed university details based on the email
  const parsedUni = useMemo(() => {
    return parseUniversityEmail(email);
  }, [email]);

  // Show university details & student ID section only for student providers with a university email
  const hasUniEmail = useMemo(() => {
    return isUniversityEmail(email);
  }, [email]);
  const isStudentBuyer = !isProvider && hasUniEmail;
  const isNormalBuyer = !isProvider && !hasUniEmail;
  const showUniversityDropdowns = isStudentBuyer || isStudentProvider;
  const availableFaculties = useMemo(
    () => getFacultiesForUniversity(selectedUniversity),
    [selectedUniversity]
  );

  const loadUserData = async () => {
    try {
      const cached = await authService.getStoredUser();
      const fresh = await authService.getCurrentUser();
      const stored = fresh || cached;
      const storedBadge = await authService.getStoredBadgeType();

      const explicitProvType = String(stored?.providerProfile?.providerType || '').toUpperCase();
      const explicitUserType = String(stored?.userProfile?.userType || '').toUpperCase();

      const isExplicitBuyer =
        stored?.role === 'USER' && !stored?.providerProfile;

      let isExt = false;
      if (isExplicitBuyer) {
        isExt = explicitUserType === 'EXTERNAL';
      } else if (explicitProvType.includes('STUDENT')) {
        isExt = false;
      } else if (explicitProvType.includes('EXTERNAL')) {
        isExt = true;
      } else if (explicitUserType === 'STUDENT') {
        isExt = false;
      } else if (explicitUserType === 'EXTERNAL') {
        isExt = true;
      } else if (storedBadge === 'STUDENT_PROVIDER' || storedBadge === 'STUDENT') {
        isExt = false;
      } else if (storedBadge === 'EXTERNAL_PROVIDER') {
        isExt = true;
      } else {
        isExt =
          stored?.role === 'PROVIDER' &&
          !stored?.email?.includes('.ac.lk') &&
          !stored?.email?.includes('student');
      }

      const isStudProv =
        !isExplicitBuyer &&
        (explicitProvType.includes('STUDENT') ||
          (!isExt && storedBadge === 'STUDENT_PROVIDER'));

      const isProv =
        !isExplicitBuyer &&
        (isExt || isStudProv || stored?.role === 'PROVIDER' || Boolean(stored?.providerProfile));

      if (stored?.providerProfile?.verificationStatus) {
        setProviderVerificationStatus(stored.providerProfile.verificationStatus);
      }

      const userEmail =
        stored?.email ||
        (isExt
          ? 'nimal@provider.demo.example'
          : isProv
          ? 'amaya@student.demo.example'
          : '22cse0373@ms.sab.ac.lk');
      setEmail(userEmail);

      const parsed = parseUniversityEmail(userEmail);
      const regNumber = parsed.regNumber;

      if (stored?.contactNumber) setContactNumber(stored.contactNumber);
      else if (stored?.userProfile?.contactNumber) setContactNumber(stored.userProfile.contactNumber);
      else setContactNumber(isExt ? '+94 77 345 6789' : '+94 77 234 5678');

      if (stored?.userProfile?.profilePictureUrl) setProfilePhotoUrl(stored.userProfile.profilePictureUrl);

      // Real full name check
      const rawName = stored?.userProfile?.fullName?.trim();
      const hasRealName = Boolean(
        rawName &&
        rawName.toUpperCase() !== regNumber.toUpperCase() &&
        rawName.toLowerCase() !== userEmail.split('@')[0].toLowerCase()
      );

      // Default name: if real full name hasn't been added yet
      if (hasRealName) {
        setFullName(rawName);
      } else {
        setFullName(isExt || isProv || !parsed.isMatched ? (rawName || '') : regNumber);
      }

      setSavedDocument(verificationReference(stored));
      const existingId = stored?.providerProfile?.verificationDocUrl || stored?.userProfile?.studentEvidenceUrl;
      // Earlier versions saved a generated filename without uploading a document.
      setStudentEvidenceFile(existingId?.startsWith('user-verification-documents/') || /^https?:\/\//i.test(existingId)
        ? 'Verification document (' + existingId.split('.').pop().split('?')[0].toUpperCase() + ')'
        : null);

      // Provider details
      if (stored?.providerProfile?.displayName) {
        setProviderDisplayName(stored.providerProfile.displayName);
      } else {
        setProviderDisplayName(isExt ? "Nimal's Rental Corner" : "Amaya's Campus Essentials");
      }

      if (stored?.providerProfile?.serviceArea) {
        setServiceArea(stored.providerProfile.serviceArea);
      } else {
        setServiceArea(isExt ? "Balangoda & Belihuloya" : "Belihuloya");
      }

      if (stored?.providerProfile?.description) {
        setAboutService(stored.providerProfile.description);
      } else {
        setAboutService(
          isExt
            ? "Cameras, equipment, and everyday rentals for students."
            : "Study essentials and affordable rentals for students."
        );
      }

      const hasUni = isUniversityEmail(userEmail);
      const isStudProvAccount = isProv && !isExt;
      const savedUni = isStudProvAccount
        ? (stored?.userProfile?.university || '')
        : (stored?.userProfile?.university || (parsed.isMatched ? parsed.university : ''));
      const savedFaculty = isStudProvAccount
        ? (stored?.userProfile?.faculty || '')
        : (stored?.userProfile?.faculty || (parsed.isMatched ? parsed.faculty : ''));
      const savedRegNo = stored?.userProfile?.universityIdNumber || '';
      const savedNic = stored?.userProfile?.nicNumber || '';
      const savedDob = stored?.userProfile?.dateOfBirth
        ? String(stored.userProfile.dateOfBirth).slice(0, 10)
        : '';
      const savedPhone = stored?.contactNumber || stored?.userProfile?.contactNumber || '';

      setSelectedUniversity(savedUni);
      setSelectedFaculty(savedFaculty);
      setStudentRegNumber(savedRegNo);
      setNicNumber(savedNic);
      setDateOfBirth(savedDob);

      if (isProv && isExt) {
        setProfileType('External provider');
      } else if (isProv) {
        setProfileType('Student provider');
      } else {
        setProfileType('Buyer');
      }

      // Completed check:
      // - Student provider: requires full name, contact, university, faculty, registration number, and uploaded student ID
      // - External provider: requires real full name
      // - Student buyer (normal user with uni email): requires full name, contact, university, faculty
      // - Normal buyer (normal user with normal email): requires full name, contact, ID number, date of birth
      if (!isProv && hasUni) {
        setIsProfileCompleted(
          Boolean(
            hasRealName &&
              savedPhone.trim() &&
              savedUni.trim() &&
              savedFaculty.trim() &&
              stored?.userProfile?.isCompleted
          )
        );
      } else if (!isProv && !hasUni) {
        setIsProfileCompleted(
          Boolean(
            hasRealName &&
              savedPhone.trim() &&
              savedNic.trim() &&
              savedDob.trim() &&
              stored?.userProfile?.isCompleted
          )
        );
      } else if (isStudProvAccount) {
        setIsProfileCompleted(
          Boolean(
            hasRealName &&
              savedPhone.trim() &&
              savedUni.trim() &&
              savedFaculty.trim() &&
              savedRegNo.trim() &&
              existingId &&
              existingId.trim() &&
              stored?.userProfile?.isCompleted
          )
        );
      } else {
        setIsProfileCompleted(
          Boolean(
            hasRealName &&
              savedPhone.trim() &&
              existingId &&
              existingId.trim() &&
              stored?.userProfile?.isCompleted
          )
        );
      }
    } catch {
      // Keep sensible initial defaults
    }
  };

  useEffect(() => {
    let active = true;
    const init = async () => {
      if (active) {
        await loadUserData();
      }
    };
    init();
    return () => {
      active = false;
    };
  }, []);

  const chooseEvidence = async source => {
    try {
      const result = source === 'files'
        ? await DocumentPicker.getDocumentAsync({
            type: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
            copyToCacheDirectory: true,
            multiple: false,
          })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 0.9,
            preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
          });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const name = asset.name || asset.fileName || asset.uri.split('/').pop() || 'evidence';
      const types = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
      const mimeType = asset.mimeType && asset.mimeType !== 'application/octet-stream'
        ? asset.mimeType : types[name.split('.').pop().toLowerCase()];
      if (!Object.values(types).includes(mimeType)) {
        Alert.alert('Unsupported file', 'Choose a PDF, JPEG, PNG or WebP file.');
        return;
      }
      if ((asset.size ?? asset.fileSize) > 8 * 1024 * 1024) {
        Alert.alert('File too large', 'Choose a document up to 8 MB.');
        return;
      }
      setSelectedEvidence({ uri: asset.uri, file: asset.file, name, mimeType });
      setStudentEvidenceFile(name);
    } catch (error) {
      Alert.alert('Could not select document', error.message || 'Please try again.');
    }
  };

  const handleChooseProfilePhoto = async (source) => {
    try {
      let selectedAsset;
      if (source === 'files') {
        const result = await DocumentPicker.getDocumentAsync({
          type: ['image/jpeg', 'image/png', 'image/webp'],
          copyToCacheDirectory: true,
          multiple: false,
        });
        if (result.canceled || !result.assets?.[0]) return;
        const asset = result.assets[0];
        const fileName = asset.name || `profile-photo-${Date.now()}.jpg`;
        const extension = fileName.split('.').pop()?.toLowerCase();
        selectedAsset = {
          uri: asset.uri,
          fileName,
          mimeType:
            asset.mimeType ||
            (extension === 'png'
              ? 'image/png'
              : extension === 'webp'
                ? 'image/webp'
                : 'image/jpeg'),
        };
      } else {
        const permission =
          source === 'camera'
            ? await ImagePicker.requestCameraPermissionsAsync()
            : await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          Alert.alert(
            source === 'camera' ? 'Camera permission required' : 'Gallery permission required',
            source === 'camera'
              ? 'Allow camera access to take a profile photo.'
              : 'Allow photo access to choose a profile photo.'
          );
          return;
        }

        const pickerOptions = {
          mediaTypes: ['images'],
          quality: 0.8,
          preferredAssetRepresentationMode:
            ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
        };
        const result =
          source === 'camera'
            ? await ImagePicker.launchCameraAsync(pickerOptions)
            : await ImagePicker.launchImageLibraryAsync(pickerOptions);
        if (result.canceled || !result.assets?.[0]) return;
        selectedAsset = result.assets[0];
      }

      setIsUploadingProfilePhoto(true);
      const { imageUrl, cleanupWarning } = await authService.uploadProfilePhoto(selectedAsset);
      setProfilePhotoUrl(imageUrl);
      if (cleanupWarning) {
        Alert.alert(
          'Photo updated',
          `Your new photo is saved, but the previous photo could not be removed: ${cleanupWarning}`
        );
      } else {
        Alert.alert('Photo updated', 'Your new profile photo has been saved.');
      }
    } catch (error) {
      Alert.alert('Photo upload failed', error.message || 'Could not save your profile photo.');
    } finally {
      setIsUploadingProfilePhoto(false);
    }
  };

  const showProfilePhotoOptions = () => {
    if (isUploadingProfilePhoto) return;
    Alert.alert('Change Photo', 'Choose how to add your profile photo.', [
      { text: 'Take Photo', onPress: () => handleChooseProfilePhoto('camera') },
      { text: 'Choose from Gallery', onPress: () => handleChooseProfilePhoto('gallery') },
      { text: 'Browse phone storage', onPress: () => handleChooseProfilePhoto('files') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleSave = async () => {
    // 1. Verify Full Name is entered
    const trimmedName = fullName.trim();
    if (
      !trimmedName ||
      (hasUniEmail && trimmedName.toUpperCase() === parsedUni.regNumber.toUpperCase())
    ) {
      Alert.alert(
        'Full Name Required',
        'Please enter your actual full name.'
      );
      return;
    }

    if (!contactNumber.trim()) {
      Alert.alert('Required', 'Please enter your contact number.');
      return;
    }

    // 2. University & Faculty validations (Student Buyer or Student Provider)
    if (showUniversityDropdowns) {
      if (!selectedUniversity.trim()) {
        Alert.alert('University Required', 'Please select your university.');
        return;
      }
      if (!selectedFaculty.trim()) {
        Alert.alert('Faculty Required', 'Please select your faculty.');
        return;
      }
    }

    // 3. Normal Buyer validations (normal user with non-university email)
    if (isNormalBuyer) {
      if (!nicNumber.trim()) {
        Alert.alert('ID Number Required', 'Please enter your National ID / Passport number.');
        return;
      }
    }
    if (isNormalBuyer || dateOfBirth.trim()) {
      const trimmedDob = dateOfBirth.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDob)) {
        Alert.alert('Date of Birth Required', 'Please enter your date of birth in YYYY-MM-DD format (e.g. 2001-05-14).');
        return;
      }
      const parsedDob = new Date(`${trimmedDob}T00:00:00Z`);
      if (Number.isNaN(parsedDob.getTime()) || parsedDob.toISOString().slice(0, 10) !== trimmedDob || parsedDob >= new Date()) {
        Alert.alert('Invalid Date of Birth', 'Please enter a valid date of birth in the past.');
        return;
      }
    }

    // 4. Student Provider university registration number validation
    if (isStudentProvider && !studentRegNumber.trim()) {
      Alert.alert('Registration Number Required', 'Please enter your student registration number.');
      return;
    }

    // 5. Provider validations (both Student Provider and External Provider)
    if (isProvider) {
      if (!providerDisplayName.trim()) {
        Alert.alert('Required', 'Please enter your Provider Display Name.');
        return;
      }
      if (!serviceArea.trim()) {
        Alert.alert('Required', 'Please enter your Service / Pickup Area.');
        return;
      }
      if (!studentEvidenceFile || !studentEvidenceFile.trim()) {
        Alert.alert(
          isExternalProvider ? 'National ID Required' : 'Student ID Required',
          isExternalProvider
            ? 'Please upload your National ID or enrolment evidence to verify your external provider profile.'
            : 'Please upload your Student ID or enrolment evidence to verify your student profile.'
        );
        return;
      }
    }

    setSaving(true);

    try {
      const result = await authService.updateProfile({
        fullName: trimmedName,
        contactNumber: contactNumber.trim(),
        providerDisplayName: isProvider ? providerDisplayName.trim() : null,
        serviceArea: isProvider ? serviceArea.trim() : null,
        description: isProvider ? aboutService.trim() : null,
        university: showUniversityDropdowns ? selectedUniversity.trim() : null,
        faculty: showUniversityDropdowns ? selectedFaculty.trim() : null,
        department: null,
        intakeBatch: null,
        studentRegistrationNumber: isStudentProvider ? studentRegNumber.trim() : null,
        nicNumber: isNormalBuyer ? nicNumber.trim() : null,
        dateOfBirth: dateOfBirth.trim() || null,
        profilePictureUrl: profilePhotoUrl,
        isProvider: isProvider,
        providerType: isProvider
          ? (isExternalProvider ? 'EXTERNAL_PROVIDER' : 'STUDENT_PROVIDER')
          : null,
        isCompleted: true,
        badgeType: isExternalProvider
          ? 'EXTERNAL_PROVIDER'
          : isStudentProvider
            ? 'STUDENT_PROVIDER'
            : isNormalBuyer
              ? 'EXTERNAL'
              : 'STUDENT',
      }, isProvider ? selectedEvidence : null);

      if (isProvider && selectedEvidence) {
        setSelectedEvidence(null);
        setStudentEvidenceFile('Verification document');
      }
      const savedUser = result?.user || result;
      setSavedDocument(verificationReference(savedUser));
      if (savedUser?.providerProfile?.verificationStatus) {
        setProviderVerificationStatus(savedUser.providerProfile.verificationStatus);
      }
      setIsProfileCompleted(true);
      setSaving(false);
      if (rentalReturn && router.canGoBack()) {
        router.dismissTo({ pathname: '/rentalDetails', params: { id: rentalReturn, profileSaved: String(Date.now()) } });
        return;
      }
      if (result?.cleanupWarning) {
        Alert.alert(
          'Profile saved',
          `Your profile was saved. ${result.cleanupWarning}`,
          [{ text: 'OK', onPress: () => setShowSuccessModal(true) }]
        );
      } else {
        setShowSuccessModal(true);
      }
    } catch (error) {
      setSaving(false);
      Alert.alert('Error', error.message || 'Failed to update profile details.');
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar style="dark" translucent backgroundColor="transparent" />

      {/* 1. TOP HEADER */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          activeOpacity={0.7}
          accessibilityLabel="Go Back"
        >
          <Ionicons name="arrow-back" size={24} color="#0F172A" />
        </TouchableOpacity>

        <Text style={styles.headerTitle}>Edit Profile</Text>

        <TouchableOpacity
          style={styles.saveHeaderBtn}
          onPress={handleSave}
          disabled={saving || isUploadingProfilePhoto}
          activeOpacity={0.7}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#2563EB" />
          ) : (
            <Text style={styles.saveHeaderBtnText}>Save</Text>
          )}
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* 2. PROFILE PHOTO SECTION */}
          <View style={styles.avatarSection}>
            <View style={styles.avatarWrapper}>
              <AppImage
                source={
                  profilePhotoUrl
                    ? { uri: profilePhotoUrl }
                    : require('../../../../../assets/images/student_avatar.jpg')
                }
                style={styles.avatarImage}
                resizeMode="cover"
              />
              <TouchableOpacity
                style={styles.cameraIconBadge}
                activeOpacity={0.8}
                onPress={showProfilePhotoOptions}
                disabled={isUploadingProfilePhoto}
              >
                {isUploadingProfilePhoto ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="camera" size={15} color="#FFFFFF" />
                )}
              </TouchableOpacity>
            </View>

            {/* Photo Action Links */}
            <View style={styles.photoActionsRow}>
              <TouchableOpacity
                onPress={showProfilePhotoOptions}
                activeOpacity={0.7}
                disabled={isUploadingProfilePhoto}
              >
                <Text style={styles.changePhotoText}>
                  {isUploadingProfilePhoto ? 'Uploading...' : 'Change Photo'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setProfilePhotoUrl(null);
                  Alert.alert(
                    'Photo Removed',
                    'Save your profile to remove the current photo from storage.'
                  );
                }}
                activeOpacity={0.7}
                disabled={isUploadingProfilePhoto}
              >
                <Text style={styles.removePhotoText}>Remove</Text>
              </TouchableOpacity>
            </View>

            {/* Verified Badge Pill: providers require Admin approval */}
            {(isProvider ? isProfileCompleted && providerVerificationStatus === 'VERIFIED' : isProfileCompleted) && (
              <View style={styles.verifiedStudentPill}>
                <Ionicons name="checkmark" size={13} color="#059669" style={{ marginRight: 5 }} />
                <Text style={styles.verifiedStudentPillText}>
                  {isExternalProvider
                    ? 'Verified external provider'
                    : isProvider
                    ? 'Verified student'
                    : 'Verified'}
                </Text>
              </View>
            )}
          </View>

          {/* 3. INPUT FORM FIELDS */}
          <View style={styles.formCard}>
            {/* Field 1: Full Name */}
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Full Name</Text>
              <View style={styles.inputBox}>
                <TextInput
                  style={styles.textInput}
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder="Enter full name"
                  placeholderTextColor="#94A3B8"
                />
              </View>
              <Text style={styles.fieldHelperText}>
                {hasUniEmail && fullName.toUpperCase() === parsedUni.regNumber.toUpperCase()
                  ? 'Default is registration number. Please enter your real full name to verify.'
                  : 'Changes to your verified name require review.'}
              </Text>
            </View>

            {/* Field 2: Email / University Email (Locked) */}
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>
                {isStudentBuyer ? 'University Email' : 'Email'}
              </Text>
              <View style={[styles.inputBox, styles.inputBoxLocked]}>
                <Text style={styles.lockedInputText} numberOfLines={1}>
                  {email}
                </Text>
                <Ionicons name="lock-closed-outline" size={17} color="#94A3B8" />
              </View>
            </View>

            {/* Field 3: Contact Number */}
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Contact Number</Text>
              <View style={styles.inputBox}>
                <TextInput
                  style={styles.textInput}
                  value={contactNumber}
                  onChangeText={setContactNumber}
                  placeholder="+94 77 234 5678"
                  placeholderTextColor="#94A3B8"
                  keyboardType="phone-pad"
                />
              </View>
            </View>

            {/* Normal Buyer Field: ID Number */}
            {isNormalBuyer && (
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>ID Number</Text>
                <View style={styles.inputBox}>
                  <TextInput
                    style={styles.textInput}
                    value={nicNumber}
                    onChangeText={setNicNumber}
                    placeholder="Enter NIC or Passport number"
                    placeholderTextColor="#94A3B8"
                    autoCapitalize="characters"
                  />
                </View>
              </View>
            )}

            {/* Field 4: Profile Type (Locked) */}
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Profile Type</Text>
              <View style={[styles.inputBox, styles.inputBoxLocked]}>
                <Text style={styles.lockedInputText}>{profileType}</Text>
                <Ionicons name="lock-closed-outline" size={17} color="#94A3B8" />
              </View>
            </View>

            {/* Student Buyer & Student Provider Fields: University & Faculty Dropdowns (+ Reg No for Student Provider) */}
            {showUniversityDropdowns && (
              <>
                {isStudentProvider && (
                  <Text style={[styles.sectionHeaderTitle, { marginTop: 8, marginBottom: 12 }]}>
                    UNIVERSITY DETAILS
                  </Text>
                )}

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>University</Text>
                  <TouchableOpacity
                    style={styles.inputBox}
                    activeOpacity={0.75}
                    onPress={() => setPickerModal('university')}
                  >
                    <Text
                      style={[
                        styles.textInput,
                        !selectedUniversity && { color: '#94A3B8' },
                      ]}
                      numberOfLines={1}
                    >
                      {selectedUniversity || 'Select your university'}
                    </Text>
                    <Ionicons name="chevron-down" size={18} color="#64748B" />
                  </TouchableOpacity>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Faculty</Text>
                  <TouchableOpacity
                    style={[
                      styles.inputBox,
                      !selectedUniversity && styles.inputBoxLocked,
                    ]}
                    activeOpacity={0.75}
                    onPress={() => {
                      if (!selectedUniversity) {
                        Alert.alert('Select University First', 'Please choose your university before selecting a faculty.');
                        return;
                      }
                      setPickerModal('faculty');
                    }}
                  >
                    <Text
                      style={[
                        styles.textInput,
                        !selectedFaculty && { color: '#94A3B8' },
                      ]}
                      numberOfLines={1}
                    >
                      {selectedFaculty || 'Select your faculty'}
                    </Text>
                    <Ionicons name="chevron-down" size={18} color="#64748B" />
                  </TouchableOpacity>
                </View>

                {isStudentProvider && (
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Student Registration Number</Text>
                    <View style={styles.inputBox}>
                      <TextInput
                        style={styles.textInput}
                        value={studentRegNumber}
                        onChangeText={setStudentRegNumber}
                        placeholder="e.g. 22CSE0373"
                        placeholderTextColor="#94A3B8"
                        autoCapitalize="characters"
                      />
                    </View>
                  </View>
                )}
              </>
            )}

            <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Date of Birth{isNormalBuyer ? '' : ' (optional)'}</Text>
                <View style={styles.inputBox}>
                  <TextInput
                    style={styles.textInput}
                    value={dateOfBirth}
                    onChangeText={setDateOfBirth}
                    placeholder="YYYY-MM-DD (e.g. 2001-05-14)"
                    placeholderTextColor="#94A3B8"
                    keyboardType="default"
                    maxLength={10}
                  />
                  <Ionicons name="calendar-outline" size={17} color="#64748B" />
                </View>
                <Text style={styles.fieldHelperText}>
                  Use YYYY-MM-DD. Your date of birth is shared with the provider when you request a rental.
                </Text>
            </View>

            {/* 4. PROVIDER INFORMATION SECTION (Shown for Student Provider and External Provider) */}
            {isProvider && (
              <View style={styles.providerSectionWrapper}>
                <Text style={styles.sectionHeaderTitle}>PROVIDER INFORMATION</Text>

                {/* Provider Display Name */}
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Provider Display Name</Text>
                  <View style={styles.inputBox}>
                    <TextInput
                      style={styles.textInput}
                      value={providerDisplayName}
                      onChangeText={setProviderDisplayName}
                      placeholder={isExternalProvider ? "e.g. Nimal's Rental Corner" : "e.g. Amaya's Campus Essentials"}
                      placeholderTextColor="#94A3B8"
                    />
                  </View>
                </View>

                {/* Service / Pickup Area */}
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Service / Pickup Area</Text>
                  <View style={styles.inputBox}>
                    <TextInput
                      style={styles.textInput}
                      value={serviceArea}
                      onChangeText={setServiceArea}
                      placeholder={isExternalProvider ? "e.g. Balangoda & Belihuloya" : "e.g. Belihuloya"}
                      placeholderTextColor="#94A3B8"
                    />
                  </View>
                </View>

                {/* About Your Service (Optional) */}
                <View style={styles.fieldGroup}>
                  <View style={styles.fieldLabelRow}>
                    <Text style={styles.fieldLabel}>About Your Service</Text>
                    <Text style={styles.optionalLabel}>Optional</Text>
                  </View>
                  <View style={styles.textAreaBox}>
                    <TextInput
                      style={styles.textAreaInput}
                      value={aboutService}
                      onChangeText={setAboutService}
                      placeholder={
                        isExternalProvider
                          ? "Cameras, equipment, and everyday rentals for students."
                          : "Study essentials and affordable rentals for students."
                      }
                      placeholderTextColor="#94A3B8"
                      multiline
                      numberOfLines={3}
                      textAlignVertical="top"
                    />
                    <View style={styles.textAreaResizeIcon}>
                      <Ionicons name="reorder-two-outline" size={14} color="#CBD5E1" />
                    </View>
                  </View>
                </View>
              </View>
            )}

            {/* 5. INFORMATION CALLOUT */}
            <View style={styles.infoCalloutCard}>
              <Ionicons
                name="information-circle-outline"
                size={20}
                color="#3B82F6"
                style={styles.infoCalloutIcon}
              />
              <Text style={styles.infoCalloutText}>
                {isProvider
                  ? 'Your provider type is linked to your verified identity and cannot be changed here.'
                  : isStudentBuyer
                  ? 'Student buyers must keep a student profile. Your account type cannot be changed here.'
                  : 'Your account type is linked to your profile and cannot be changed here.'}
              </Text>
            </View>

            {/* 6. ID / EVIDENCE ATTACHMENT SECTION (Shown for Student Providers and External Providers) */}
            {isProvider && (
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>
                  {isExternalProvider
                    ? 'National ID or Enrolment Evidence'
                    : 'Student ID or Enrolment Evidence'}{' '}
                  {!studentEvidenceFile && <Text style={{ color: '#EF4444' }}>* (Required)</Text>}
                </Text>
                <TouchableOpacity
                  style={[
                    styles.idUploadCard,
                    !studentEvidenceFile && styles.idUploadCardEmpty,
                  ]}
                  disabled={saving}
                  onPress={() => {
                    Alert.alert(
                      isExternalProvider ? 'National ID Upload' : 'Student ID Upload',
                      isExternalProvider
                        ? 'Choose a PDF document or clear photo of your National ID card or official enrolment evidence.'
                        : 'Choose a PDF document or clear photo of your student ID card or official enrolment letter.',
                      [
                        {
                          text: 'Gallery',
                          onPress: () => chooseEvidence('gallery'),
                        },
                        { text: 'Documents', onPress: () => chooseEvidence('files') },
                        { text: 'Cancel', style: 'cancel' },
                      ]
                    );
                  }}
                  activeOpacity={0.8}
                >
                  <View
                    style={[
                      styles.idIconBox,
                      !studentEvidenceFile && { backgroundColor: '#F1F5F9' },
                    ]}
                  >
                    <Ionicons
                      name={studentEvidenceFile ? 'card-outline' : 'cloud-upload-outline'}
                      size={22}
                      color={studentEvidenceFile ? '#2563EB' : '#64748B'}
                    />
                  </View>
                  <View style={styles.idInfoCol}>
                    <Text
                      style={[
                        styles.idTitle,
                        !studentEvidenceFile && { color: '#475569', fontWeight: '600' },
                      ]}
                      numberOfLines={1}
                    >
                      {studentEvidenceFile ||
                        (isExternalProvider
                          ? 'Upload National ID or evidence'
                          : 'Upload Student ID card')}
                    </Text>
                    <Text style={styles.idSubtitle}>
                      {selectedEvidence
                        ? 'Save changes to submit for admin review.'
                        : studentEvidenceFile
                          ? 'Uploaded. Tap to replace.'
                          : 'PDF, JPG, PNG or WebP (up to 8 MB)'}
                    </Text>
                  </View>
                  <View style={styles.idCheckBadge}>
                    {studentEvidenceFile ? (
                      <Ionicons name="checkmark-circle" size={20} color="#059669" />
                    ) : (
                      <Ionicons name="add-circle-outline" size={20} color="#2563EB" />
                    )}
                  </View>
                </TouchableOpacity>
                {!selectedEvidence && <VerificationDocument reference={savedDocument} color="#2563EB" />}
              </View>
            )}

            {/* 8. SAVE CHANGES BUTTON */}
            <TouchableOpacity
              style={styles.saveChangesBtn}
              onPress={handleSave}
              disabled={saving || isUploadingProfilePhoto}
              activeOpacity={0.85}
            >
              {saving ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.saveChangesBtnText}>Save Changes</Text>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* DROPDOWN PICKER MODAL (University / Faculty) */}
      <Modal
        visible={pickerModal !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setPickerModal(null)}
      >
        <TouchableOpacity
          style={styles.pickerBackdrop}
          activeOpacity={1}
          onPress={() => setPickerModal(null)}
        >
          <View style={styles.pickerSheet} onStartShouldSetResponder={() => true}>
            <View style={styles.pickerHeader}>
              <Text style={styles.pickerTitle}>
                {pickerModal === 'university' ? 'Select University' : 'Select Faculty'}
              </Text>
              <TouchableOpacity onPress={() => setPickerModal(null)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.pickerList} showsVerticalScrollIndicator={false}>
              {(pickerModal === 'university'
                ? SRI_LANKAN_UNIVERSITIES.map((u) => u.name)
                : availableFaculties
              ).map((item) => {
                const isSelected =
                  pickerModal === 'university'
                    ? selectedUniversity === item
                    : selectedFaculty === item;
                return (
                  <TouchableOpacity
                    key={item}
                    style={[
                      styles.pickerOption,
                      isSelected && styles.pickerOptionSelected,
                    ]}
                    onPress={() => {
                      if (pickerModal === 'university') {
                        setSelectedUniversity(item);
                        const nextFaculties = getFacultiesForUniversity(item);
                        if (!nextFaculties.includes(selectedFaculty)) {
                          setSelectedFaculty('');
                        }
                      } else {
                        setSelectedFaculty(item);
                      }
                      setPickerModal(null);
                    }}
                  >
                    <Text
                      style={[
                        styles.pickerOptionText,
                        isSelected && styles.pickerOptionTextSelected,
                      ]}
                    >
                      {item}
                    </Text>
                    {isSelected && (
                      <Ionicons name="checkmark" size={18} color="#2563EB" />
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* 9. SUCCESS CONFIRMATION MODAL */}
      <Modal
        visible={showSuccessModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSuccessModal(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setShowSuccessModal(false)}
        >
          <View style={styles.successModalCard}>
            <View style={styles.successModalIconBox}>
              <Ionicons name="checkmark-circle" size={44} color="#059669" />
            </View>
            <Text style={styles.successModalTitle}>Profile Updated</Text>
            <Text style={styles.successModalMessage}>
              {isProvider && providerVerificationStatus !== 'VERIFIED'
                ? `Your ${isExternalProvider ? 'External Provider' : 'Student Provider'} profile has been saved and submitted for admin verification.`
                : `Your ${isStudentProvider ? 'Student Provider' : isExternalProvider ? 'External Provider' : hasUniEmail ? 'Student Buyer' : 'Buyer'} profile details have been saved and verified!`}
            </Text>

            <TouchableOpacity
              style={styles.successDoneBtn}
              onPress={() => {
                setShowSuccessModal(false);
                router.replace('/profile');
              }}
              activeOpacity={0.85}
            >
              <Text style={styles.successDoneBtnText}>Done</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  saveHeaderBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  saveHeaderBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#2563EB',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 36,
  },
  // Avatar Section
  avatarSection: {
    alignItems: 'center',
    paddingTop: 24,
    paddingBottom: 20,
  },
  avatarWrapper: {
    width: 96,
    height: 96,
    borderRadius: 48,
    position: 'relative',
    marginBottom: 12,
  },
  avatarImage: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: '#E2E8F0',
  },
  cameraIconBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  photoActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 24,
    marginBottom: 14,
  },
  changePhotoText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2563EB',
  },
  removePhotoText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#EF4444',
  },
  verifiedStudentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 20,
  },
  verifiedStudentPillText: {
    color: '#059669',
    fontSize: 12.5,
    fontWeight: '700',
  },
  // Form fields
  formCard: {
    paddingHorizontal: 20,
  },
  fieldGroup: {
    marginBottom: 18,
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
    marginBottom: 8,
  },
  fieldLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  optionalLabel: {
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '500',
  },
  inputBox: {
    height: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  inputBoxLocked: {
    backgroundColor: '#F8FAFC',
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    color: '#0F172A',
    fontWeight: '500',
  },
  lockedInputText: {
    flex: 1,
    fontSize: 15,
    color: '#64748B',
    fontWeight: '500',
  },
  fieldHelperText: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 6,
  },
  // Provider Section
  providerSectionWrapper: {
    marginTop: 6,
    marginBottom: 4,
  },
  sectionHeaderTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 16,
  },
  textAreaBox: {
    minHeight: 88,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 10,
    position: 'relative',
  },
  textAreaInput: {
    fontSize: 15,
    color: '#0F172A',
    fontWeight: '500',
    lineHeight: 20,
    minHeight: 68,
  },
  textAreaResizeIcon: {
    position: 'absolute',
    bottom: 6,
    right: 8,
  },
  // Info callout
  infoCalloutCard: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#DBEAFE',
    borderRadius: 12,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 18,
  },
  infoCalloutIcon: {
    marginRight: 10,
    marginTop: 1,
  },
  infoCalloutText: {
    flex: 1,
    fontSize: 13,
    color: '#1E40AF',
    lineHeight: 18,
    fontWeight: '500',
  },
  // Student ID upload card
  idUploadCard: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  idUploadCardEmpty: {
    borderColor: '#93C5FD',
    backgroundColor: '#F0F9FF',
    borderStyle: 'dashed',
  },
  idIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  idInfoCol: {
    flex: 1,
  },
  idTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 2,
  },
  idSubtitle: {
    fontSize: 11.5,
    color: '#64748B',
  },
  idCheckBadge: {
    marginLeft: 8,
  },
  // Collapsible Accordion
  accordionContainer: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    marginBottom: 22,
    overflow: 'hidden',
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FAFAFA',
  },
  accordionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#475569',
  },
  accordionContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  detailRow: {
    marginBottom: 12,
  },
  detailLabel: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
    marginBottom: 2,
  },
  detailValue: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  correctionBox: {
    marginTop: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  correctionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 2,
  },
  correctionMessage: {
    fontSize: 12.5,
    color: '#64748B',
    lineHeight: 17,
  },
  // Save button
  saveChangesBtn: {
    height: 48,
    borderRadius: 10,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  saveChangesBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  // Success Modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  successModalCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 20,
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 6,
  },
  successModalIconBox: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  successModalTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 6,
  },
  successModalMessage: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 22,
  },
  successDoneBtn: {
    width: '100%',
    height: 46,
    borderRadius: 12,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  successDoneBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  // Dropdown Picker Modal
  pickerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  pickerSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '70%',
    paddingBottom: 24,
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  pickerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  pickerList: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  pickerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    paddingHorizontal: 12,
    borderRadius: 10,
    marginBottom: 4,
  },
  pickerOptionSelected: {
    backgroundColor: '#EFF6FF',
  },
  pickerOptionText: {
    flex: 1,
    fontSize: 14,
    color: '#1E293B',
    marginRight: 8,
  },
  pickerOptionTextSelected: {
    fontWeight: '600',
    color: '#2563EB',
  },
});
