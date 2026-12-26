export type StudyListKey = 'blind75' | 'neetcode150' | 'grind75';

export interface StudyListDef {
  key: StudyListKey;
  label: string;
  ids: Set<string>;
}

// Canonical Blind 75 problems (75)
const BLIND_75 = [
  // Arrays & Hashing
  '1', '217', '242', '49', '347', '238', '271', '128',
  // Two Pointers
  '125', '15', '11',
  // Sliding Window
  '121', '3', '424', '76',
  // Stack
  '20',
  // Binary Search
  '153', '33',
  // Linked List
  '206', '21', '143', '19', '23', '141',
  // Trees
  '226', '104', '100', '572', '235', '102', '98', '230', '105', '124', '297',
  // Tries
  '208', '211', '212',
  // Heap
  '295',
  // Backtracking
  '39', '79',
  // Graphs
  '200', '133', '417', '207', '261', '323', '269',
  // 1-D DP
  '70', '198', '213', '5', '647', '91', '322', '152', '139', '300',
  // 2-D DP
  '62', '1143',
  // Greedy
  '53', '55',
  // Intervals
  '57', '56', '435', '252', '253',
  // Math & Geometry
  '48', '54', '73',
  // Bit Manipulation
  '191', '338', '190', '268', '371',
];

// Canonical NeetCode 150 problems (Blind 75 + 75 additional core problems)
const NEETCODE_150 = [
  ...BLIND_75,
  // Arrays & Hashing (1)
  '36',
  // Two Pointers (2)
  '167', '42',
  // Sliding Window (2)
  '567', '239',
  // Stack (6)
  '155', '150', '22', '739', '853', '84',
  // Binary Search (5)
  '704', '74', '875', '981', '4',
  // Linked List (5)
  '138', '2', '287', '146', '25',
  // Trees (4)
  '543', '110', '199', '1448',
  // Heap / Priority Queue (6)
  '703', '1046', '973', '215', '621', '355',
  // Backtracking (7)
  '78', '46', '90', '40', '131', '17', '51',
  // Graphs (6)
  '695', '994', '286', '130', '210', '684', '127',
  // Advanced Graphs (6)
  '332', '1584', '743', '778', '787',
  // 1-D DP (2)
  '746', '416',
  // 2-D DP (9)
  '309', '518', '494', '97', '329', '115', '72', '312', '10',
  // Greedy (6)
  '45', '134', '846', '1899', '763', '678',
  // Intervals (1)
  '1851',
  // Math & Geometry (5)
  '202', '66', '50', '43', '2013',
  // Bit Manipulation (2)
  '136', '7',
];

// Canonical Grind 75 (Tech Interview Handbook) problems (75)
const GRIND_75 = [
  '1', '20', '21', '121', '125', '226', '242', '704', '733', '235',
  '110', '141', '232', '278', '383', '70', '409', '206', '169', '67',
  '543', '876', '104', '217', '53', '57', '542', '973', '3', '15',
  '102', '133', '150', '207', '208', '322', '238', '155', '98', '200',
  '994', '33', '39', '46', '56', '236', '981', '721', '75', '139',
  '416', '8', '54', '78', '199', '5', '62', '105', '11', '17',
  '79', '438', '310', '621', '146', '230', '76', '297', '42', '295',
  '127', '224', '1235', '23', '84',
];

export const STUDY_LISTS: StudyListDef[] = [
  { key: 'blind75', label: 'Blind 75', ids: new Set(BLIND_75) },
  { key: 'neetcode150', label: 'NeetCode 150', ids: new Set(NEETCODE_150) },
  { key: 'grind75', label: 'Grind 75', ids: new Set(GRIND_75) },
];

export const STUDY_LIST_MAP = new Map<StudyListKey, StudyListDef>(
  STUDY_LISTS.map((l) => [l.key, l]),
);
