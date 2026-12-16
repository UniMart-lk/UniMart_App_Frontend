/**
 * Sri Lankan Universities and their Faculties for Student Buyer profile selection.
 */
export const SRI_LANKAN_UNIVERSITIES = [
  {
    name: 'Sabaragamuwa University of Sri Lanka',
    faculties: [
      'Faculty of Agricultural Sciences',
      'Faculty of Applied Sciences',
      'Faculty of Computing',
      'Faculty of Geomatics',
      'Faculty of Management Studies',
      'Faculty of Medicine',
      'Faculty of Social Sciences and Languages',
      'Faculty of Technology',
    ],
  },
  {
    name: 'University of Colombo',
    faculties: [
      'Faculty of Arts',
      'Faculty of Education',
      'Faculty of Indigenous Medicine',
      'Faculty of Law',
      'Faculty of Management and Finance',
      'Faculty of Medicine',
      'Faculty of Nursing',
      'Faculty of Science',
      'Faculty of Technology',
    ],
  },
  {
    name: 'University of Peradeniya',
    faculties: [
      'Faculty of Agriculture',
      'Faculty of Allied Health Sciences',
      'Faculty of Arts',
      'Faculty of Dental Sciences',
      'Faculty of Engineering',
      'Faculty of Management',
      'Faculty of Medicine',
      'Faculty of Science',
      'Faculty of Veterinary Medicine and Animal Science',
    ],
  },
  {
    name: 'University of Sri Jayewardenepura',
    faculties: [
      'Faculty of Allied Health Sciences',
      'Faculty of Applied Sciences',
      'Faculty of Computing',
      'Faculty of Dental Sciences',
      'Faculty of Engineering',
      'Faculty of Humanities and Social Sciences',
      'Faculty of Management Studies and Commerce',
      'Faculty of Medical Sciences',
      'Faculty of Technology',
      'Faculty of Urban and Aquatic Bioresources',
    ],
  },
  {
    name: 'University of Kelaniya',
    faculties: [
      'Faculty of Commerce and Management Studies',
      'Faculty of Computing and Technology',
      'Faculty of Humanities',
      'Faculty of Medicine',
      'Faculty of Science',
      'Faculty of Social Sciences',
    ],
  },
  {
    name: 'University of Moratuwa',
    faculties: [
      'Faculty of Architecture',
      'Faculty of Business',
      'Faculty of Engineering',
      'Faculty of Information Technology',
      'Faculty of Medicine',
    ],
  },
  {
    name: 'University of Ruhuna',
    faculties: [
      'Faculty of Agriculture',
      'Faculty of Allied Health Sciences',
      'Faculty of Engineering',
      'Faculty of Fisheries and Marine Sciences & Technology',
      'Faculty of Humanities and Social Sciences',
      'Faculty of Management and Finance',
      'Faculty of Medicine',
      'Faculty of Science',
      'Faculty of Technology',
    ],
  },
  {
    name: 'University of Jaffna',
    faculties: [
      'Faculty of Agriculture',
      'Faculty of Allied Health Sciences',
      'Faculty of Arts',
      'Faculty of Engineering',
      'Faculty of Management Studies and Commerce',
      'Faculty of Medicine',
      'Faculty of Science',
      'Faculty of Technology',
    ],
  },
  {
    name: 'Eastern University, Sri Lanka',
    faculties: [
      'Faculty of Agriculture',
      'Faculty of Arts and Culture',
      'Faculty of Commerce and Management',
      'Faculty of Health-Care Sciences',
      'Faculty of Science',
      'Faculty of Technology',
    ],
  },
  {
    name: 'South Eastern University of Sri Lanka',
    faculties: [
      'Faculty of Applied Sciences',
      'Faculty of Arts and Culture',
      'Faculty of Engineering',
      'Faculty of Islamic Studies and Arabic Language',
      'Faculty of Management and Commerce',
      'Faculty of Technology',
    ],
  },
  {
    name: 'Rajarata University of Sri Lanka',
    faculties: [
      'Faculty of Agriculture',
      'Faculty of Applied Sciences',
      'Faculty of Management Studies',
      'Faculty of Medicine and Allied Sciences',
      'Faculty of Social Sciences and Humanities',
      'Faculty of Technology',
    ],
  },
  {
    name: 'Wayamba University of Sri Lanka',
    faculties: [
      'Faculty of Agriculture and Plantation Management',
      'Faculty of Applied Sciences',
      'Faculty of Business Studies and Finance',
      'Faculty of Livestock, Fisheries and Nutrition',
      'Faculty of Medicine',
      'Faculty of Technology',
    ],
  },
  {
    name: 'Uva Wellassa University of Sri Lanka',
    faculties: [
      'Faculty of Animal Science and Export Agriculture',
      'Faculty of Applied Sciences',
      'Faculty of Management',
      'Faculty of Technological Studies',
    ],
  },
  {
    name: 'University of Vavuniya',
    faculties: [
      'Faculty of Applied Science',
      'Faculty of Business Studies',
      'Faculty of Technological Studies',
    ],
  },
  {
    name: 'University of the Visual & Performing Arts',
    faculties: [
      'Faculty of Dance and Drama',
      'Faculty of Music',
      'Faculty of Visual Arts',
    ],
  },
  {
    name: 'The Open University of Sri Lanka',
    faculties: [
      'Faculty of Education',
      'Faculty of Engineering Technology',
      'Faculty of Health Sciences',
      'Faculty of Humanities and Social Sciences',
      'Faculty of Management Studies',
      'Faculty of Natural Sciences',
    ],
  },
  {
    name: 'Gampaha Wickramarachchi University of Indigenous Medicine',
    faculties: [
      'Faculty of Indigenous Health Sciences and Technology',
      'Faculty of Indigenous Medicine',
      'Faculty of Indigenous Social Sciences and Management Studies',
    ],
  },
  {
    name: 'General Sir John Kotelawala Defence University',
    faculties: [
      'Faculty of Allied Health Sciences',
      'Faculty of Built Environment & Spatial Sciences',
      'Faculty of Computing',
      'Faculty of Criminal Justice',
      'Faculty of Defence & Strategic Studies',
      'Faculty of Engineering',
      'Faculty of Law',
      'Faculty of Management, Social Sciences & Humanities',
      'Faculty of Medicine',
      'Faculty of Technology',
    ],
  },
  {
    name: 'Sri Lanka Institute of Information Technology (SLIIT)',
    faculties: [
      'Faculty of Business',
      'Faculty of Computing',
      'Faculty of Engineering',
      'Faculty of Humanities and Sciences',
      'School of Architecture',
    ],
  },
  {
    name: 'NSBM Green University',
    faculties: [
      'Faculty of Business',
      'Faculty of Computing',
      'Faculty of Engineering',
      'Faculty of Science',
    ],
  },
  {
    name: 'Informatics Institute of Technology (IIT)',
    faculties: [
      'School of Computing',
      'School of Business',
    ],
  },
  {
    name: 'CINEC Campus',
    faculties: [
      'Faculty of Engineering & Technology',
      'Faculty of Health Sciences',
      'Faculty of Management & Social Sciences',
      'Faculty of Maritime Sciences',
    ],
  },
];

export function getFacultiesForUniversity(universityName) {
  const match = SRI_LANKAN_UNIVERSITIES.find(
    (u) => u.name.toLowerCase() === String(universityName || '').trim().toLowerCase()
  );
  return match ? match.faculties : [];
}
