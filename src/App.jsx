import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Check,
  Plus,
  Heart,
  Sparkles,
  Calendar,
  List,
  Inbox,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Trash2,
  Edit3,
  MessageCircle,
  ArrowRight,
  ArrowRightLeft,
  Settings,
  Download,
  Upload,
  RotateCcw,
  Eye,
  EyeOff,
  X,
  CheckCircle2,
  AlertTriangle,
  Info,
  ShieldCheck,
  GripVertical
} from 'lucide-react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  signInAnonymously,
  onAuthStateChanged
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  runTransaction,
  onSnapshot
} from 'firebase/firestore';
import { firebaseConfig } from './firebaseConfig';

// ---------------------------------------------------------------------------
// Firebase Setup (Safe Initialization with Fallback)
// ---------------------------------------------------------------------------
let firebaseApp = null;
let auth = null;
let db = null;
const appId = 'mars-nur';

try {
  if (firebaseConfig && firebaseConfig.apiKey) {
    firebaseApp = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
    auth = getAuth(firebaseApp);
    db = getFirestore(firebaseApp);
  }
} catch (err) {
  console.warn('Firebase init skipped, using local mode:', err);
}

const LOCAL_STORAGE_KEY = 'mars_nur_wedding_state_v1';
const AUTHOR_STORAGE_KEY = 'mars_nur_author_v1';
const COLLAPSED_STORAGE_KEY = 'mars_nur_collapsed_v1';
const PRE_REPLACE_BACKUP_KEY = 'mars_nur_pre_replace_backup_v1';
const DOC_COLLECTION = 'mars_nur_wedding';
const DOC_ID = 'shared_state';

function normalizeSharedState(raw) {
  return {
    tasks: Array.isArray(raw?.tasks) ? raw.tasks : [],
    notes: Array.isArray(raw?.notes) ? raw.notes : [],
    collapsedDays:
      raw?.collapsedDays && typeof raw.collapsedDays === 'object' && !Array.isArray(raw.collapsedDays)
        ? raw.collapsedDays
        : {},
    updatedAt: new Date().toISOString()
  };
}

// ---------------------------------------------------------------------------
// Date Utilities (Wed, Dec 30, 2026 -> Sat, Jan 23, 2027)
// ---------------------------------------------------------------------------
const START_DATE = new Date(2026, 11, 30); // Dec 30, 2026
const WEDDING_DATE = new Date(2027, 0, 23); // Jan 23, 2027

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

function formatDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function generateDaysList() {
  const days = [];
  const cursor = new Date(START_DATE);
  while (cursor <= WEDDING_DATE) {
    const key = formatDateKey(cursor);
    const diffMs = WEDDING_DATE.getTime() - cursor.getTime();
    const daysLeft = Math.round(diffMs / (1000 * 60 * 60 * 24));
    let tag = '';
    if (key === '2026-12-31') tag = "New Year's Eve";
    if (key === '2027-01-01') tag = 'Open Buffer Day — Off work';
    if (key === '2027-01-23') tag = 'Wedding Day';

    days.push({
      key,
      dayShort: DAY_NAMES[cursor.getDay()],
      dateNum: cursor.getDate(),
      monthShort: MONTH_NAMES[cursor.getMonth()],
      monthFull: FULL_MONTH_NAMES[cursor.getMonth()],
      year: cursor.getFullYear(),
      label: `${DAY_NAMES[cursor.getDay()]}, ${MONTH_NAMES[cursor.getMonth()]} ${cursor.getDate()}`,
      fullLabel: `${DAY_NAMES[cursor.getDay()]}, ${FULL_MONTH_NAMES[cursor.getMonth()]} ${cursor.getDate()}, ${cursor.getFullYear()}`,
      daysLeft,
      tag,
      isWeddingDay: key === '2027-01-23',
      isNYE: key === '2026-12-31',
      isBufferDay: key === '2027-01-01'
    });
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

const ALL_DAYS = generateDaysList();

function getDefaultActiveDayKey() {
  const now = new Date();
  const todayKey = formatDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  const found = ALL_DAYS.find((d) => d.key === todayKey);
  if (found) return found.key;
  if (now > WEDDING_DATE) return '2027-01-23';
  return '2026-12-30';
}

function getLiveCountdownDays() {
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const refDate = todayMidnight < START_DATE ? START_DATE : todayMidnight;
  const diff = Math.round((WEDDING_DATE.getTime() - refDate.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(0, diff);
}

// ---------------------------------------------------------------------------
// Pre-populated Initial State (STRICTLY SHARED JOINT ITEMS ONLY)
// ---------------------------------------------------------------------------
function getInitialSeedState() {
  return {
    tasks: [
      // Wed, Dec 30, 2026
      {
        id: 't-dec30-1',
        dayKey: '2026-12-30',
        title: 'Send medical/test results to Maryam for home printing',
        tag: 'Docs',
        note: 'Moved from Thu Dec 31 to today — Maryam printing at home',
        completed: false,
        completedBy: null,
        completedAt: null,
        createdBy: 'Nur',
        createdAt: '2026-12-30T09:00:00Z'
      },
      {
        id: 't-dec30-2',
        dayKey: '2026-12-30',
        title: 'Kick off wedding invitation distribution',
        tag: 'Invites',
        note: "Coordinate with Maryam & Nuru's sister; confirm final files/copies are in hand",
        completed: false,
        completedBy: null,
        completedAt: null,
        createdBy: 'Nur',
        createdAt: '2026-12-30T09:01:00Z'
      },
      {
        id: 't-dec30-3',
        dayKey: '2026-12-30',
        title: 'Quick joint check-in',
        tag: 'Sync',
        note: '',
        completed: false,
        completedBy: null,
        completedAt: null,
        createdBy: 'Nur',
        createdAt: '2026-12-30T09:02:00Z'
      },
      // Thu, Dec 31, 2026 (New Year's Eve)
      {
        id: 't-dec31-1',
        dayKey: '2026-12-31',
        title: 'Pick up Maryam',
        tag: 'Errand',
        note: '',
        completed: false,
        completedBy: null,
        completedAt: null,
        createdBy: 'Nur',
        createdAt: '2026-12-30T09:03:00Z'
      },
      {
        id: 't-dec31-2',
        dayKey: '2026-12-31',
        title: 'Take passport photos',
        tag: 'Docs',
        note: '',
        completed: false,
        completedBy: null,
        completedAt: null,
        createdBy: 'Nur',
        createdAt: '2026-12-30T09:04:00Z'
      },
      {
        id: 't-dec31-3',
        dayKey: '2026-12-31',
        title: 'Open Providus Bank Joint account',
        tag: 'Bank',
        note: 'Confirm required IDs/documents & NYE hours beforehand',
        completed: false,
        completedBy: null,
        completedAt: null,
        createdBy: 'Nur',
        createdAt: '2026-12-30T09:05:00Z'
      },
      {
        id: 't-dec31-4',
        dayKey: '2026-12-31',
        title: 'Trip to Suleja',
        tag: 'Errand',
        note: '',
        completed: false,
        completedBy: null,
        completedAt: null,
        createdBy: 'Nur',
        createdAt: '2026-12-30T09:06:00Z'
      },
      // Open Tab (Unscheduled / To Confirm)
      {
        id: 't-open-1',
        dayKey: 'open',
        title: "Confirm Maryam's ring size & preferred style",
        tag: 'Ring',
        note: 'Needed so sister can proceed — lab-grown diamond, silver, Qatar/Saudi Arabia',
        completed: false,
        completedBy: null,
        completedAt: null,
        createdBy: 'Nur',
        createdAt: '2026-12-30T09:07:00Z'
      },
      {
        id: 't-open-2',
        dayKey: 'open',
        title: 'Confirm final invitation files/copies are in hand',
        tag: 'Invites',
        note: '',
        completed: false,
        completedBy: null,
        completedAt: null,
        createdBy: 'Nur',
        createdAt: '2026-12-30T09:08:00Z'
      },
      {
        id: 't-open-3',
        dayKey: 'open',
        title: 'Confirm no separate Thu printing trip is needed',
        tag: 'Docs',
        note: '',
        completed: false,
        completedBy: null,
        completedAt: null,
        createdBy: 'Nur',
        createdAt: '2026-12-30T09:09:00Z'
      },
      {
        id: 't-open-4',
        dayKey: 'open',
        title: 'Verify Providus Bank Joint account documents & NYE hours',
        tag: 'Bank',
        note: '',
        completed: false,
        completedBy: null,
        completedAt: null,
        createdBy: 'Nur',
        createdAt: '2026-12-30T09:10:00Z'
      },
      {
        id: 't-open-5',
        dayKey: 'open',
        title: 'Plan Friday, Jan 1 open buffer day',
        tag: 'Plan',
        note: '',
        completed: false,
        completedBy: null,
        completedAt: null,
        createdBy: 'Nur',
        createdAt: '2026-12-30T09:11:00Z'
      }
    ],
    notes: [
      {
        id: 'n-dec30-1',
        dayKey: '2026-12-30',
        author: 'Nur',
        text: "Let's confirm final invitation copies are ready before sending out today.",
        createdAt: '2026-12-30T09:12:00Z'
      },
      {
        id: 'n-dec31-1',
        dayKey: '2026-12-31',
        author: 'Nur',
        text: 'Confirm no separate printing trip is needed Thursday since medical results moved to home printing on Wed Dec 30.',
        createdAt: '2026-12-30T09:13:00Z'
      }
    ],
    collapsedDays: {},
    updatedAt: new Date().toISOString()
  };
}

const TAG_OPTIONS = ['Errand', 'Docs', 'Invites', 'Bank', 'Ring', 'Sync', 'Plan'];

function generateId(prefix = 'id') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function formatTimeStamp(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    const mon = MONTH_NAMES[d.getMonth()];
    const day = d.getDate();
    let hours = d.getHours();
    const mins = String(d.getMinutes()).padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return `${mon} ${day} · ${hours}:${mins} ${ampm}`;
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------------------
// Subtle Blush & Sage Confetti Burst
// ---------------------------------------------------------------------------
function ConfettiBurst({ active, onDone }) {
  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => {
      if (onDone) onDone();
    }, 1800);
    return () => clearTimeout(t);
  }, [active, onDone]);

  const pieces = useMemo(() => {
    const colors = ['#E8C5C8', '#D49FA5', '#9E5E66', '#7A9A82', '#EBF1EC', '#D9C5B2'];
    return Array.from({ length: 26 }, (_, i) => ({
      id: i,
      color: colors[i % colors.length],
      left: `${12 + Math.random() * 76}%`,
      delay: `${Math.random() * 0.25}s`,
      duration: `${1.0 + Math.random() * 0.65}s`,
      size: `${6 + Math.random() * 5}px`,
      rotation: Math.random() * 360
    }));
  }, [active]);

  if (!active) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      {pieces.map((p) => (
        <span
          key={p.id}
          style={{
            position: 'absolute',
            top: '20%',
            left: p.left,
            width: p.size,
            height: p.size,
            backgroundColor: p.color,
            borderRadius: p.id % 2 === 0 ? '999px' : '2px',
            transform: `rotate(${p.rotation}deg)`,
            animation: `confettiFall ${p.duration} ease-out ${p.delay} forwards`,
            opacity: 0.92
          }}
        />
      ))}
    </div>
  );
}

function SortableTaskItem({ id, disabled, children }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id, disabled });

  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
    zIndex: isDragging ? 20 : undefined,
    position: isDragging ? 'relative' : undefined
  };

  return (
    <div ref={setNodeRef} style={style}>
      {children({ dragHandleProps: { ...attributes, ...listeners }, isDragging })}
    </div>
  );
}

function SortableTaskList({ dayKey, tasks, editingTaskId, onReorder, renderTask }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const setGrabbingBody = (grabbing) => {
    document.body.classList.toggle('is-dragging-task', grabbing);
  };

  useEffect(() => () => setGrabbingBody(false), []);

  const handleDragEnd = (event) => {
    setGrabbingBody(false);
    const { active, over } = event;
    if (over && active.id !== over.id) {
      onReorder(dayKey, active.id, over.id);
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={() => setGrabbingBody(true)}
      onDragCancel={() => setGrabbingBody(false)}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        {tasks.map((task) => (
          <SortableTaskItem key={task.id} id={task.id} disabled={editingTaskId === task.id}>
            {({ dragHandleProps, isDragging }) =>
              renderTask(task, {
                dragHandleProps,
                isDragging,
                canReorder: tasks.length > 1
              })
            }
          </SortableTaskItem>
        ))}
      </SortableContext>
    </DndContext>
  );
}

// ---------------------------------------------------------------------------
// Main Application Component
// ---------------------------------------------------------------------------
export default function App() {
  const [user, setUser] = useState(null);
  const [syncStatus, setSyncStatus] = useState(() => (db ? 'syncing' : 'local')); // 'synced' | 'syncing' | 'error' | 'local'
  const [hasLoadedRemote, setHasLoadedRemote] = useState(() => !db);
  const [data, setData] = useState(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {}
    return getInitialSeedState();
  });
  const [collapsedDays, setCollapsedDays] = useState(() => {
    try {
      const saved = localStorage.getItem(COLLAPSED_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {}
    return {};
  });

  const [author, setAuthor] = useState(() => {
    try {
      const saved = localStorage.getItem(AUTHOR_STORAGE_KEY);
      if (saved === 'Mar' || saved === 'Nur') return saved;
    } catch {}
    return 'Nur';
  });

  const [viewMode, setViewMode] = useState('day'); // 'day' | 'timeline' | 'open'
  const [activeDayKey, setActiveDayKey] = useState(getDefaultActiveDayKey);
  const [hideCompleted, setHideCompleted] = useState(false);
  const [notesOpen, setNotesOpen] = useState(true);
  const [confettiActive, setConfettiActive] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  // Task creation inputs
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskTag, setNewTaskTag] = useState('Errand');
  const [newTaskNote, setNewTaskNote] = useState('');
  const [showAddDetails, setShowAddDetails] = useState(false);

  // Task inline editing
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [editingTag, setEditingTag] = useState('Errand');
  const [editingNote, setEditingNote] = useState('');
  const [expandedNoteTaskId, setExpandedNoteTaskId] = useState(null);
  const [moveTaskId, setMoveTaskId] = useState(null);

  // Day notes input
  const [newNoteText, setNewNoteText] = useState('');
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [editingNoteText, setEditingNoteText] = useState('');

  const pillStripRef = useRef(null);
  const fileInputRef = useRef(null);
  const settingsRef = useRef(null);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 2400);
  };

  useEffect(() => {
    const onDocClick = (e) => {
      if (settingsOpen && settingsRef.current && !settingsRef.current.contains(e.target)) {
        setSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [settingsOpen]);

  // Persist selected author locally
  const handleSelectAuthor = (nextAuthor) => {
    setAuthor(nextAuthor);
    try {
      localStorage.setItem(AUTHOR_STORAGE_KEY, nextAuthor);
    } catch {}
  };

  // Inject Google Fonts & micro-animation keyframes
  useEffect(() => {
    const id = 'mars-nur-fonts-style';
    if (!document.getElementById(id)) {
      const link = document.createElement('link');
      link.id = id + '-link';
      link.rel = 'stylesheet';
      link.href =
        'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500&family=DM+Sans:wght@400;500;600&display=swap';
      document.head.appendChild(link);

      const style = document.createElement('style');
      style.id = id;
      style.textContent = `
        :root {
          --bg-cream: #FAF7F2;
          --card-ivory: #FFFFFF;
          --blush-soft: #E8C5C8;
          --blush-mid: #D49FA5;
          --rose-deep: #9E5E66;
          --sage: #7A9A82;
          --sage-tint: #EBF1EC;
          --charcoal: #2E2926;
          --taupe: #7E746D;
          --hairline: #ECE5DC;
        }
        body {
          background-color: var(--bg-cream);
          color: var(--charcoal);
          font-family: 'DM Sans', -apple-system, BlinkMacSystemFont, sans-serif;
          -webkit-font-smoothing: antialiased;
        }
        .font-display {
          font-family: 'Cormorant Garamond', Georgia, serif;
        }
        .no-scrollbar::-webkit-scrollbar {
          display: none;
        }
        .no-scrollbar {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
        @keyframes confettiFall {
          0% { transform: translateY(0) rotate(0deg) scale(1); opacity: 1; }
          100% { transform: translateY(420px) rotate(540deg) scale(0.75); opacity: 0; }
        }
        @keyframes popCheck {
          0% { transform: scale(0.84); }
          50% { transform: scale(1.14); }
          100% { transform: scale(1); }
        }
        .animate-pop-check {
          animation: popCheck 0.22s ease-out;
        }
      `;
      document.head.appendChild(style);
    }
  }, []);

  // Firebase Auth initialization FIRST
  useEffect(() => {
    if (!auth) {
      setSyncStatus('local');
      return;
    }
    const initAuth = async () => {
      try {
        await signInAnonymously(auth);
      } catch (err) {
        console.warn('Auth failed:', err);
        setSyncStatus('error');
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
    });
    return () => unsubscribe();
  }, []);

  // Firestore real-time subscription (never writes until server confirms state)
  useEffect(() => {
    if (!db || !user) return;
    setSyncStatus('syncing');
    const docRef = doc(db, 'artifacts', appId, 'public', 'data', DOC_COLLECTION, DOC_ID);

    const unsubscribe = onSnapshot(
      docRef,
      (snapshot) => {
        if (snapshot.exists()) {
          const remoteData = snapshot.data();
          if (remoteData && Array.isArray(remoteData.tasks)) {
            setData(remoteData);
            try {
              localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(remoteData));
            } catch {}
            setHasLoadedRemote(true);
            setSyncStatus('synced');
          }
        } else if (!snapshot.metadata.fromCache) {
          runTransaction(db, async (tx) => {
            const existing = await tx.get(docRef);
            if (!existing.exists()) {
              tx.set(docRef, normalizeSharedState(getInitialSeedState()));
            }
          })
            .then(() => {
              setHasLoadedRemote(true);
              setSyncStatus('synced');
            })
            .catch((err) => {
              console.warn('Firestore initial seed failed:', err);
              setSyncStatus('error');
            });
        }
      },
      (err) => {
        console.warn('Firestore snapshot error:', err);
        setSyncStatus('error');
      }
    );

    return () => unsubscribe();
  }, [user]);

  // Atomic read-modify-write so stale tabs can never overwrite remote tasks/notes
  const mutateSharedState = async (updater) => {
    if (db) {
      if (!user || !hasLoadedRemote) {
        showToast('Still syncing latest checklist — try again in a moment');
        return null;
      }
      const previousData = data;
      const optimistic = normalizeSharedState(updater(previousData));
      setData(optimistic);
      setSyncStatus('syncing');
      const docRef = doc(db, 'artifacts', appId, 'public', 'data', DOC_COLLECTION, DOC_ID);
      try {
        const committed = await runTransaction(db, async (tx) => {
          const snap = await tx.get(docRef);
          const base = snap.exists() ? snap.data() : getInitialSeedState();
          const next = normalizeSharedState(updater(base));
          tx.set(docRef, next);
          return next;
        });
        setData(committed);
        try {
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(committed));
        } catch {}
        setSyncStatus('synced');
        return committed;
      } catch (err) {
        console.warn('Firestore transaction failed:', err);
        setData(previousData);
        setSyncStatus('error');
        showToast('Could not sync — check your connection');
        return null;
      }
    }

    const next = normalizeSharedState(updater(data));
    setData(next);
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(next));
    } catch {}
    return next;
  };

  // Explicit full-document replace for JSON import / plan reset
  const replaceSharedState = async (nextState) => {
    if (db && (!user || !hasLoadedRemote)) {
      showToast('Still syncing latest checklist — try again in a moment');
      return false;
    }
    const previousData = data;
    try {
      localStorage.setItem(PRE_REPLACE_BACKUP_KEY, JSON.stringify(previousData));
    } catch {}
    const replacement = normalizeSharedState(nextState);
    if (db) {
      setData(replacement);
      setSyncStatus('syncing');
      const docRef = doc(db, 'artifacts', appId, 'public', 'data', DOC_COLLECTION, DOC_ID);
      try {
        await runTransaction(db, async (tx) => {
          tx.set(docRef, replacement);
        });
        try {
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(replacement));
        } catch {}
        setSyncStatus('synced');
        return true;
      } catch (err) {
        console.warn('Firestore replace failed:', err);
        setData(previousData);
        setSyncStatus('error');
        showToast('Could not sync — check your connection');
        return false;
      }
    }

    setData(replacement);
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(replacement));
    } catch {}
    return true;
  };

  // Scroll active day pill into view smoothly
  useEffect(() => {
    if (viewMode !== 'day' || !pillStripRef.current) return;
    const activeEl = pillStripRef.current.querySelector(`[data-day-key="${activeDayKey}"]`);
    if (activeEl && activeEl.scrollIntoView) {
      activeEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [activeDayKey, viewMode]);

  // Overall progress calculations (scheduled + open joint items)
  const totalTasks = data.tasks.length;
  const completedTasks = data.tasks.filter((t) => t.completed).length;
  const overallPercent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
  const openTasksCount = data.tasks.filter((t) => t.dayKey === 'open' && !t.completed).length;
  const countdownDays = useMemo(() => getLiveCountdownDays(), []);

  const currentDayMeta =
    viewMode === 'open'
      ? {
          key: 'open',
          label: 'Open / To Confirm',
          fullLabel: 'Open Joint Items',
          tag: 'Unscheduled',
          daysLeft: countdownDays
        }
      : ALL_DAYS.find((d) => d.key === activeDayKey) || ALL_DAYS[0];

  const dayTasksAll = data.tasks.filter((t) => t.dayKey === currentDayMeta.key);
  const visibleTasks = hideCompleted ? dayTasksAll.filter((t) => !t.completed) : dayTasksAll;
  const dayCompletedCount = dayTasksAll.filter((t) => t.completed).length;
  const dayPercent =
    dayTasksAll.length > 0 ? Math.round((dayCompletedCount / dayTasksAll.length) * 100) : 0;
  const dayNotes = (data.notes || []).filter((n) => n.dayKey === currentDayMeta.key);

  // Task actions
  const toggleTask = async (taskId) => {
    const target = data.tasks.find((t) => t.id === taskId);
    if (!target) return;
    const nextCompleted = !target.completed;
    const completedBy = nextCompleted ? author : null;
    const completedAt = nextCompleted ? new Date().toISOString() : null;
    const committed = await mutateSharedState((current) => ({
      ...current,
      tasks: (current.tasks || []).map((t) =>
        t.id === taskId
          ? { ...t, completed: nextCompleted, completedBy, completedAt }
          : t
      )
    }));
    if (!committed) return;

    if (nextCompleted && target.dayKey !== 'open') {
      const sameDay = (committed.tasks || []).filter((t) => t.dayKey === target.dayKey);
      if (sameDay.length > 0 && sameDay.every((t) => t.completed)) {
        setConfettiActive(true);
      }
    }
  };

  const handleAddTask = async (e, targetDayKey = currentDayMeta.key) => {
    e.preventDefault();
    const trimmed = newTaskTitle.trim();
    if (!trimmed) return;
    const newItem = {
      id: generateId('t'),
      dayKey: targetDayKey,
      title: trimmed,
      tag: newTaskTag,
      note: newTaskNote.trim(),
      completed: false,
      completedBy: null,
      completedAt: null,
      createdBy: author,
      createdAt: new Date().toISOString()
    };
    const ok = await mutateSharedState((current) => {
      const tasks = current.tasks || [];
      return {
        ...current,
        tasks: tasks.some((t) => t.id === newItem.id) ? tasks : [...tasks, newItem]
      };
    });
    if (!ok) return;
    setNewTaskTitle('');
    setNewTaskNote('');
    setShowAddDetails(false);
    showToast(`Added by ${author}`);
  };

  const startEditTask = (task) => {
    setEditingTaskId(task.id);
    setEditingTitle(task.title);
    setEditingTag(task.tag || 'Errand');
    setEditingNote(task.note || '');
  };

  const saveEditTask = async (taskId) => {
    const trimmedTitle = editingTitle.trim();
    if (!trimmedTitle) return;
    const tag = editingTag;
    const trimmedNote = editingNote.trim();
    const ok = await mutateSharedState((current) => ({
      ...current,
      tasks: (current.tasks || []).map((t) =>
        t.id === taskId ? { ...t, title: trimmedTitle, tag, note: trimmedNote } : t
      )
    }));
    if (!ok) return;
    setEditingTaskId(null);
    showToast('Updated');
  };

  const deleteTask = async (taskId) => {
    const ok = await mutateSharedState((current) => ({
      ...current,
      tasks: (current.tasks || []).filter((t) => t.id !== taskId)
    }));
    if (ok) showToast('Removed');
  };

  const moveTaskToDay = async (taskId, newDayKey) => {
    const ok = await mutateSharedState((current) => ({
      ...current,
      tasks: (current.tasks || []).map((t) =>
        t.id === taskId ? { ...t, dayKey: newDayKey } : t
      )
    }));
    if (!ok) return;
    setMoveTaskId(null);
    const label =
      newDayKey === 'open'
        ? 'Open tab'
        : ALL_DAYS.find((d) => d.key === newDayKey)?.label || newDayKey;
    showToast(`Moved to ${label}`);
  };

  const reorderTasksInDay = async (dayKey, activeId, overId) => {
    if (!activeId || !overId || activeId === overId) return;
    await mutateSharedState((current) => {
      const tasks = current.tasks || [];
      const fromIndex = tasks.findIndex((t) => t.id === activeId && t.dayKey === dayKey);
      const toIndex = tasks.findIndex((t) => t.id === overId && t.dayKey === dayKey);
      if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return current;
      return {
        ...current,
        tasks: arrayMove(tasks, fromIndex, toIndex)
      };
    });
  };

  // Note actions
  const handleAddNote = async (e) => {
    e.preventDefault();
    const trimmed = newNoteText.trim();
    if (!trimmed) return;
    const note = {
      id: generateId('n'),
      dayKey: currentDayMeta.key,
      author,
      text: trimmed,
      createdAt: new Date().toISOString()
    };
    const ok = await mutateSharedState((current) => {
      const notes = current.notes || [];
      return {
        ...current,
        notes: notes.some((n) => n.id === note.id) ? notes : [...notes, note]
      };
    });
    if (!ok) return;
    setNewNoteText('');
    setNotesOpen(true);
    showToast(`Note posted as ${author}`);
  };

  const saveEditNote = async (noteId) => {
    const trimmedText = editingNoteText.trim();
    if (!trimmedText) return;
    const ok = await mutateSharedState((current) => ({
      ...current,
      notes: (current.notes || []).map((n) =>
        n.id === noteId ? { ...n, text: trimmedText } : n
      )
    }));
    if (ok) setEditingNoteId(null);
  };

  const deleteNote = async (noteId) => {
    await mutateSharedState((current) => ({
      ...current,
      notes: (current.notes || []).filter((n) => n.id !== noteId)
    }));
  };

  // Collapse / Wrap Up Day (local UI preference only — never overwrites Firestore)
  const updateCollapsedDays = (updater) => {
    setCollapsedDays((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const toggleCollapseDay = (dayKey) => {
    updateCollapsedDays((prev) => ({ ...prev, [dayKey]: !prev[dayKey] }));
  };

  const handleWrapUpAndNext = () => {
    const idx = ALL_DAYS.findIndex((d) => d.key === activeDayKey);
    updateCollapsedDays((prev) => ({ ...prev, [activeDayKey]: true }));
    if (idx >= 0 && idx < ALL_DAYS.length - 1) {
      setActiveDayKey(ALL_DAYS[idx + 1].key);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast('Day wrapped up ✨');
    } else {
      setConfettiActive(true);
      showToast('Wedding Day ready!');
    }
  };

  // Export / Import / Reset
  const handleExportJSON = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mars-nur-backup-${formatDateKey(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setSettingsOpen(false);
    showToast('Backup exported');
  };

  const handleImportJSON = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const parsed = JSON.parse(ev.target.result);
        if (parsed && Array.isArray(parsed.tasks)) {
          const ok = await replaceSharedState(parsed);
          if (ok) showToast('Backup restored');
        }
      } catch {
        showToast('Invalid backup file');
      }
    };
    reader.readAsText(file);
    setSettingsOpen(false);
  };

  const handleResetDefaults = async () => {
    const ok = await replaceSharedState(getInitialSeedState());
    if (!ok) return;
    setConfirmResetOpen(false);
    setSettingsOpen(false);
    showToast("Mar's Nur plan reset");
  };

  // Tag pill styling helper
  const getTagBadgeClass = (tag) => {
    switch (tag) {
      case 'Ring':
        return 'bg-[#F8ECEE] text-[#9E5E66] border-[#E8C5C8]';
      case 'Docs':
        return 'bg-[#EBF1EC] text-[#56745E] border-[#C9D8CD]';
      case 'Bank':
        return 'bg-[#F9F2E8] text-[#8B6A3F] border-[#E6D3B8]';
      case 'Invites':
        return 'bg-[#F5EEF3] text-[#7D556F] border-[#DFCFDA]';
      case 'Errand':
      case 'Sync':
      case 'Plan':
      default:
        return 'bg-[#F6F2EE] text-[#7E746D] border-[#ECE5DC]';
    }
  };

  // Reusable Task Row
  const renderTaskItem = (task, { dragHandleProps = {}, isDragging = false, canReorder = false } = {}) => {
    const isEditing = editingTaskId === task.id;
    const isNoteOpen = expandedNoteTaskId === task.id;
    const isMoving = moveTaskId === task.id;

    if (isEditing) {
      return (
        <div
          key={task.id}
          className="rounded-2xl border border-[#D49FA5] bg-[#FDFBFA] p-3.5 shadow-sm"
        >
          <input
            type="text"
            value={editingTitle}
            onChange={(e) => setEditingTitle(e.target.value)}
            className="w-full rounded-xl border border-[#ECE5DC] bg-white px-3 py-2 text-sm text-[#2E2926] focus:border-[#D49FA5] focus:outline-none"
            placeholder="Task title"
            autoFocus
          />
          <input
            type="text"
            value={editingNote}
            onChange={(e) => setEditingNote(e.target.value)}
            className="mt-2 w-full rounded-xl border border-[#ECE5DC] bg-white px-3 py-1.5 text-xs text-[#7E746D] focus:border-[#D49FA5] focus:outline-none"
            placeholder="Short note (optional)"
          />
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1">
              {TAG_OPTIONS.map((tOpt) => (
                <button
                  key={tOpt}
                  type="button"
                  onClick={() => setEditingTag(tOpt)}
                  className={`rounded-full border px-2 py-0.5 text-[10.5px] font-medium transition ${
                    editingTag === tOpt
                      ? 'border-[#9E5E66] bg-[#F8ECEE] text-[#9E5E66]'
                      : 'border-[#ECE5DC] bg-white text-[#7E746D]'
                  }`}
                >
                  {tOpt}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setEditingTaskId(null)}
                className="rounded-full px-3 py-1 text-xs text-[#7E746D] hover:bg-[#F6F2EE]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => saveEditTask(task.id)}
                className="rounded-full bg-[#2E2926] px-3.5 py-1 text-xs font-medium text-white hover:bg-[#443C38]"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        key={task.id}
        className={`group rounded-2xl border transition-all duration-200 has-[.drag-handle:focus-visible]:ring-2 has-[.drag-handle:focus-visible]:ring-[#D49FA5] ${
          isDragging
            ? 'border-[#D49FA5] bg-white shadow-[0_12px_28px_rgba(46,41,38,0.12)] ring-1 ring-[#E8C5C8]'
            : task.completed
            ? 'border-[#DCE6DE] bg-[#EBF1EC]/55'
            : 'border-[#ECE5DC] bg-white hover:border-[#DFD5CA]'
        }`}
      >
        <div className="flex items-start gap-2.5 px-3.5 py-3">
          {canReorder && (
            <button
              type="button"
              {...dragHandleProps}
              aria-label={`Reorder ${task.title}`}
              title="Drag to reorder"
              className="drag-handle -ml-1.5 -mt-0.5 flex shrink-0 cursor-grab items-center justify-center rounded-lg p-1.5 text-[#C8BEB6] transition hover:bg-[#FAF7F2] hover:text-[#7E746D] focus-visible:bg-[#FAF0F1] focus-visible:text-[#9E5E66] active:cursor-grabbing"
            >
              <GripVertical className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          {/* Circular Checkbox */}
          <button
            type="button"
            onClick={() => toggleTask(task.id)}
            aria-label={`Mark ${task.title} as ${task.completed ? 'incomplete' : 'complete'}`}
            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-all active:scale-90 ${
              task.completed
                ? 'animate-pop-check border-[#7A9A82] bg-[#7A9A82] text-white'
                : 'border-[#D4C9BF] bg-white hover:border-[#D49FA5]'
            }`}
          >
            {task.completed && <Check className="h-3 w-3 stroke-[3]" />}
          </button>

          {/* Task Content (wraps cleanly on phones and long titles) */}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span
                onClick={() => toggleTask(task.id)}
                className={`cursor-pointer break-words text-[14px] leading-snug [text-wrap:pretty] transition ${
                  task.completed ? 'text-[#7E746D] line-through' : 'font-medium text-[#2E2926]'
                }`}
              >
                {task.title}
              </span>
              {task.tag && (
                <span
                  className={`hidden shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-medium sm:inline-flex ${getTagBadgeClass(
                    task.tag
                  )}`}
                >
                  {task.tag}
                </span>
              )}
            </div>
            {task.completed && task.completedBy && (
              <p className="mt-0.5 hidden text-[10.5px] text-[#5F7B66] sm:block">
                Done by {task.completedBy}
                {task.completedAt ? ` · ${formatTimeStamp(task.completedAt)}` : ''}
              </p>
            )}
            <div className="mt-1.5 flex items-center justify-between gap-2 sm:hidden">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                {task.tag && (
                  <span
                    className={`inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 text-[9.5px] font-medium ${getTagBadgeClass(
                      task.tag
                    )}`}
                  >
                    {task.tag}
                  </span>
                )}
                {task.completed && task.completedBy && (
                  <p className="text-[10.5px] text-[#5F7B66]">
                    Done by {task.completedBy}
                    {task.completedAt ? ` · ${formatTimeStamp(task.completedAt)}` : ''}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => setMoveTaskId(isMoving ? null : task.id)}
                  title="Move to Day"
                  aria-label={`Move ${task.title} to another day`}
                  className={`rounded-lg p-1.5 transition ${
                    isMoving
                      ? 'bg-[#FAF0F1] text-[#9E5E66]'
                      : 'text-[#9B9089] hover:bg-[#FAF7F2] hover:text-[#2E2926]'
                  }`}
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => startEditTask(task)}
                  title="Edit task"
                  aria-label={`Edit ${task.title}`}
                  className="rounded-lg p-1.5 text-[#9B9089] transition hover:bg-[#FAF7F2] hover:text-[#2E2926]"
                >
                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteTask(task.id)}
                  title="Delete task"
                  aria-label={`Delete ${task.title}`}
                  className="rounded-lg p-1.5 text-[#9B9089] transition hover:bg-[#F8ECEE] hover:text-[#9E5E66]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          {/* Inline Action Controls */}
          <div
            className={`${task.note ? 'flex' : 'hidden sm:flex'} shrink-0 items-center gap-0.5`}
          >
            {task.note && (
              <button
                type="button"
                onClick={() => setExpandedNoteTaskId(isNoteOpen ? null : task.id)}
                title="Toggle note"
                aria-label={`Toggle note for ${task.title}`}
                className={`rounded-lg p-1.5 transition ${
                  isNoteOpen
                    ? 'bg-[#F8ECEE] text-[#9E5E66]'
                    : 'text-[#9B9089] hover:bg-[#FAF7F2] hover:text-[#2E2926]'
                }`}
              >
                <Info className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setMoveTaskId(isMoving ? null : task.id)}
              title="Move to Day"
              aria-label={`Move ${task.title} to another day`}
              className="hidden rounded-lg p-1.5 text-[#9B9089] transition hover:bg-[#FAF7F2] hover:text-[#2E2926] sm:inline-flex"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => startEditTask(task)}
              title="Edit task"
              aria-label={`Edit ${task.title}`}
              className="hidden rounded-lg p-1.5 text-[#9B9089] transition hover:bg-[#FAF7F2] hover:text-[#2E2926] sm:inline-flex"
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => deleteTask(task.id)}
              title="Delete task"
              aria-label={`Delete ${task.title}`}
              className="hidden rounded-lg p-1.5 text-[#9B9089] transition hover:bg-[#F8ECEE] hover:text-[#9E5E66] sm:inline-flex"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Expandable Note Drawer */}
        {isNoteOpen && task.note && (
          <div className="border-t border-[#ECE5DC] bg-[#FAF7F2]/80 px-4 py-2.5 text-xs leading-relaxed text-[#5F554F]">
            <span className="block min-w-0 break-words">{task.note}</span>
          </div>
        )}

        {/* Move to Day Selector */}
        {isMoving && (
          <div className="flex flex-wrap items-center gap-2 border-t border-[#ECE5DC] bg-[#FAF7F2] px-3.5 py-2.5">
            <span className="text-[11px] font-medium text-[#7E746D]">Move to:</span>
            <select
              defaultValue={task.dayKey}
              onChange={(e) => moveTaskToDay(task.id, e.target.value)}
              className="flex-1 rounded-lg border border-[#ECE5DC] bg-white px-2.5 py-1 text-xs text-[#2E2926] focus:border-[#D49FA5] focus:outline-none"
            >
              <option value="open">Open / Unscheduled</option>
              {ALL_DAYS.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.label} {d.tag ? `(${d.tag})` : ''}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setMoveTaskId(null)}
              className="rounded p-1 text-[#7E746D] hover:text-[#2E2926]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    );
  };

  const isCurrentCollapsed = viewMode === 'day' && Boolean(collapsedDays[activeDayKey]);

  return (
    <div className="min-h-screen bg-[#FAF7F2] pb-24 text-[#2E2926]">
      <ConfettiBurst active={confettiActive} onDone={() => setConfettiActive(false)} />

      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#2E2926] px-4 py-2 text-xs font-medium text-white shadow-lg transition-all sm:bottom-6">
          {toastMsg}
        </div>
      )}

      {/* Main Centered Container */}
      <div className="mx-auto max-w-2xl px-4 pt-5 sm:px-6 sm:pt-8">
        {/* Header Card */}
        <header className="relative rounded-3xl border border-[#ECE5DC] bg-white px-5 pb-5 pt-5 shadow-[0_8px_30px_rgba(46,41,38,0.03)] sm:px-7">
          {/* Top Utility Row: Author Toggle (Mar / Nur) + Sync + Settings */}
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center rounded-full border border-[#ECE5DC] bg-[#FAF7F2] p-0.5 text-xs">
              <span className="hidden px-2 text-[11px] text-[#7E746D] sm:inline">Tag as:</span>
              {['Mar', 'Nur'].map((person) => (
                <button
                  key={person}
                  type="button"
                  onClick={() => handleSelectAuthor(person)}
                  className={`rounded-full px-3.5 py-1 text-[11.5px] font-medium transition ${
                    author === person
                      ? 'bg-white text-[#9E5E66] shadow-sm'
                      : 'text-[#7E746D] hover:text-[#2E2926]'
                  }`}
                >
                  {person}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div
                className="inline-flex items-center gap-1.5 rounded-full border border-[#ECE5DC] bg-[#FAF7F2] px-2.5 py-1 text-[11px] text-[#7E746D]"
                title={
                  syncStatus === 'synced'
                    ? 'Live synced'
                    : syncStatus === 'error'
                    ? 'Sync error — check connection'
                    : syncStatus === 'syncing'
                    ? 'Syncing with Firestore'
                    : 'Saved locally on device'
                }
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    syncStatus === 'synced'
                      ? 'bg-[#7A9A82]'
                      : syncStatus === 'syncing'
                      ? 'animate-pulse bg-[#D49FA5]'
                      : syncStatus === 'error'
                      ? 'bg-[#C45D5D]'
                      : 'bg-[#BEB3AA]'
                  }`}
                />
                <span className="hidden sm:inline">
                  {syncStatus === 'synced'
                    ? 'Synced'
                    : syncStatus === 'syncing'
                    ? 'Syncing'
                    : syncStatus === 'error'
                    ? 'Offline'
                    : 'Local'}
                </span>
              </div>

              <div className="relative" ref={settingsRef}>
                <button
                  type="button"
                  onClick={() => setSettingsOpen((v) => !v)}
                  aria-label="Settings"
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-[#ECE5DC] bg-[#FAF7F2] text-[#7E746D] transition hover:bg-[#F1EAE2] hover:text-[#2E2926]"
                >
                  <Settings className="h-3.5 w-3.5" />
                </button>

                {settingsOpen && (
                  <div className="absolute right-0 top-9 z-40 w-60 rounded-2xl border border-[#ECE5DC] bg-white p-2 shadow-xl">
                    <div className="mb-1.5 flex items-start gap-2 rounded-xl bg-[#FAF7F2] px-2.5 py-2 text-[11px] leading-snug text-[#7E746D]">
                      <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7A9A82]" />
                      <span>Strictly shared joint tasks for Maryam &amp; Nuru only.</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleExportJSON}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs text-[#2E2926] hover:bg-[#FAF7F2]"
                    >
                      <Download className="h-3.5 w-3.5 text-[#7E746D]" />
                      Export JSON Backup
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs text-[#2E2926] hover:bg-[#FAF7F2]"
                    >
                      <Upload className="h-3.5 w-3.5 text-[#7E746D]" />
                      Import JSON Backup
                    </button>
                    <div className="my-1 border-t border-[#ECE5DC]" />
                    <button
                      type="button"
                      onClick={() => setConfirmResetOpen(true)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs text-[#9E5E66] hover:bg-[#F8ECEE]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset to initial Mar&rsquo;s Nur plan
                    </button>
                  </div>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={handleImportJSON}
                />
              </div>
            </div>
          </div>

          {/* Couple Brand Title & Live Countdown */}
          <div className="mt-4 text-center">
            <h1 className="font-display flex items-center justify-center gap-2 text-4xl font-semibold tracking-tight text-[#2E2926] sm:text-5xl">
              <span>Mar&rsquo;s Nur</span>
            </h1>

            <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-[#E8C5C8] bg-[#FAF0F1] px-4 py-1.5 text-xs font-medium text-[#9E5E66]">
              <Heart className="h-3.5 w-3.5 fill-[#D49FA5] text-[#D49FA5]" />
              <span className="font-display text-[15px] font-semibold">
                {countdownDays === 0
                  ? 'Today is our Wedding Day!'
                  : `${countdownDays} day${countdownDays === 1 ? '' : 's'} to go`}
              </span>
              <span className="text-[#B8898E]">· Sat, Jan 23, 2027</span>
            </div>
          </div>

          {/* Overall Progress Bar */}
          <div className="mt-5">
            <div className="mb-1.5 flex items-center justify-between text-[11.5px] text-[#7E746D]">
              <span>Overall joint checklist</span>
              <span className="font-medium text-[#2E2926]">
                {completedTasks} / {totalTasks} done ({overallPercent}%)
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#EFE9E2]">
              <div
                className="h-full rounded-full bg-[#7A9A82] transition-all duration-500 ease-out"
                style={{ width: `${overallPercent}%` }}
              />
            </div>
          </div>
        </header>

        {/* Pinned Open Items Banner */}
        {openTasksCount > 0 && viewMode !== 'open' && (
          <button
            type="button"
            onClick={() => setViewMode('open')}
            className="mt-3.5 flex w-full items-center justify-between rounded-2xl border border-[#E8C5C8] bg-[#FAF0F1]/80 px-4 py-2.5 text-left transition hover:bg-[#FAF0F1]"
          >
            <div className="flex items-center gap-2.5 text-xs text-[#6E454A]">
              <Inbox className="h-4 w-4 shrink-0 text-[#9E5E66]" />
              <span>
                <strong>{openTasksCount}</strong> open joint item{openTasksCount === 1 ? '' : 's'} to confirm or schedule
              </span>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[#9E5E66]" />
          </button>
        )}

        {/* Desktop Sticky Navigation Tabs */}
        <div className="mt-4 hidden items-center justify-between gap-2 sm:flex">
          <div className="inline-flex rounded-full border border-[#ECE5DC] bg-white p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setViewMode('day')}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition ${
                viewMode === 'day'
                  ? 'bg-[#2E2926] text-white'
                  : 'text-[#7E746D] hover:text-[#2E2926]'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              Today / Day
            </button>
            <button
              type="button"
              onClick={() => setViewMode('timeline')}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition ${
                viewMode === 'timeline'
                  ? 'bg-[#2E2926] text-white'
                  : 'text-[#7E746D] hover:text-[#2E2926]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Timeline
            </button>
            <button
              type="button"
              onClick={() => setViewMode('open')}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition ${
                viewMode === 'open'
                  ? 'bg-[#2E2926] text-white'
                  : 'text-[#7E746D] hover:text-[#2E2926]'
              }`}
            >
              <Inbox className="h-3.5 w-3.5" />
              Open
              {openTasksCount > 0 && (
                <span
                  className={`ml-0.5 rounded-full px-1.5 text-[10px] ${
                    viewMode === 'open' ? 'bg-white/20 text-white' : 'bg-[#F8ECEE] text-[#9E5E66]'
                  }`}
                >
                  {openTasksCount}
                </span>
              )}
            </button>
          </div>

          {viewMode === 'day' && (
            <button
              type="button"
              onClick={() => setActiveDayKey(getDefaultActiveDayKey())}
              className="rounded-full border border-[#ECE5DC] bg-white px-3.5 py-1.5 text-[11.5px] font-medium text-[#7E746D] hover:bg-[#FAF0F1] hover:text-[#9E5E66]"
            >
              Jump to Today
            </button>
          )}
        </div>

        {/* Horizontal Scrollable Day Pill Strip (25 days) */}
        {viewMode === 'day' && (
          <div
            ref={pillStripRef}
            className="no-scrollbar mt-3.5 flex gap-2 overflow-x-auto pb-2 pt-0.5"
          >
            {ALL_DAYS.map((d) => {
              const dayItems = data.tasks.filter((t) => t.dayKey === d.key);
              const doneCount = dayItems.filter((t) => t.completed).length;
              const isCollapsed = Boolean(collapsedDays[d.key]);
              const allDone = dayItems.length > 0 && doneCount === dayItems.length;
              const hasTasks = dayItems.length > 0;
              const isSelected = d.key === activeDayKey;

              return (
                <button
                  key={d.key}
                  data-day-key={d.key}
                  type="button"
                  onClick={() => setActiveDayKey(d.key)}
                  className={`flex min-w-[58px] shrink-0 flex-col items-center rounded-2xl border px-2.5 py-2 transition ${
                    isSelected
                      ? d.isWeddingDay
                        ? 'border-[#9E5E66] bg-[#9E5E66] text-white shadow-sm'
                        : 'border-[#2E2926] bg-[#2E2926] text-white shadow-sm'
                      : d.isWeddingDay
                      ? 'border-[#E8C5C8] bg-[#FAF0F1] text-[#9E5E66]'
                      : allDone || isCollapsed
                      ? 'border-[#D5E1D8] bg-[#EBF1EC]/70 text-[#2E2926]'
                      : 'border-[#ECE5DC] bg-white text-[#2E2926] hover:border-[#D4C9BF]'
                  }`}
                >
                  <span
                    className={`text-[10px] font-medium uppercase tracking-wider ${
                      isSelected ? 'text-white/80' : 'text-[#7E746D]'
                    }`}
                  >
                    {d.dayShort}
                  </span>
                  <span className="font-display text-lg font-semibold leading-tight">
                    {d.dateNum}
                  </span>
                  <div className="mt-0.5 flex h-2.5 items-center justify-center">
                    {d.isWeddingDay ? (
                      <Heart
                        className={`h-2.5 w-2.5 ${
                          isSelected ? 'fill-white text-white' : 'fill-[#D49FA5] text-[#D49FA5]'
                        }`}
                      />
                    ) : allDone || isCollapsed ? (
                      <Check
                        className={`h-3 w-3 stroke-[3] ${
                          isSelected ? 'text-[#B8D4BE]' : 'text-[#7A9A82]'
                        }`}
                      />
                    ) : hasTasks ? (
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isSelected ? 'bg-[#E8C5C8]' : 'bg-[#D49FA5]'
                        }`}
                      />
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-transparent" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* ================================================================= */}
        {/* VIEW 1: TODAY / DAY PAGE OR OPEN TAB                              */}
        {/* ================================================================= */}
        {(viewMode === 'day' || viewMode === 'open') && (
          <main className="mt-3 space-y-4">
            {isCurrentCollapsed ? (
              <button
                type="button"
                onClick={() => toggleCollapseDay(activeDayKey)}
                className="flex w-full items-center justify-between rounded-2xl border border-[#D5E1D8] bg-[#EBF1EC] px-5 py-4 text-left transition hover:bg-[#E1EAE3]"
              >
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="h-5 w-5 text-[#7A9A82]" />
                  <div>
                    <p className="font-display text-xl font-semibold text-[#2E2926]">
                      {currentDayMeta.label}
                    </p>
                    <p className="text-xs text-[#5F7B66]">
                      {dayCompletedCount}/{dayTasksAll.length} done · wrapped up · tap to reopen
                    </p>
                  </div>
                </div>
                <ChevronDown className="h-4 w-4 text-[#7A9A82]" />
              </button>
            ) : (
              <>
                {/* Celebratory Wedding Day Card (Sat, Jan 23, 2027) */}
                {currentDayMeta.isWeddingDay && (
                  <div className="rounded-3xl border border-[#E8C5C8] bg-gradient-to-br from-[#FBF2F3] via-white to-[#F7ECEE] p-6 text-center shadow-[0_10px_30px_rgba(212,159,165,0.2)]">
                    <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#9E5E66] shadow-sm">
                      <Heart className="h-5 w-5 fill-[#D49FA5] text-[#D49FA5]" />
                    </div>
                    <h2 className="font-display text-3xl font-semibold text-[#2E2926]">
                      Maryam &amp; Nuru · Wedding Day
                    </h2>
                    <p className="mt-1 text-xs tracking-wide text-[#9E5E66]">
                      Abuja, Nigeria · Saturday, January 23, 2027
                    </p>
                  </div>
                )}

                {/* NYE Alert Banner (Thu, Dec 31, 2026) */}
                {currentDayMeta.isNYE && (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-[#E7CFA7] bg-[#FCF6EA] px-4 py-3 text-xs text-[#7D5E29]">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B88635]" />
                    <span>
                      <strong>New Year&rsquo;s Eve:</strong> Confirm Providus Bank branch hours — branches may close early.
                    </span>
                  </div>
                )}

                {/* Main Checklist Card */}
                <section className="rounded-3xl border border-[#ECE5DC] bg-white p-5 shadow-[0_8px_30px_rgba(46,41,38,0.03)] sm:p-6">
                  {/* Day Header */}
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#F3EEE8] pb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-2xl font-semibold text-[#2E2926] sm:text-3xl">
                          {currentDayMeta.fullLabel}
                        </h2>
                        {currentDayMeta.tag && (
                          <span className="rounded-full bg-[#FAF0F1] px-2.5 py-0.5 text-[11px] font-medium text-[#9E5E66]">
                            {currentDayMeta.tag}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[#7E746D]">
                        {viewMode === 'open'
                          ? 'Unscheduled joint items & open gaps to confirm'
                          : currentDayMeta.daysLeft === 0
                          ? 'Today is the big day!'
                          : `${currentDayMeta.daysLeft} day${
                              currentDayMeta.daysLeft === 1 ? '' : 's'
                            } to go`}
                        {dayTasksAll.length > 0 && ` · ${dayCompletedCount}/${dayTasksAll.length} done`}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {dayCompletedCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setHideCompleted((v) => !v)}
                          className="inline-flex items-center gap-1 rounded-full border border-[#ECE5DC] bg-[#FAF7F2] px-2.5 py-1 text-[11px] text-[#7E746D] hover:text-[#2E2926]"
                        >
                          {hideCompleted ? (
                            <>
                              <Eye className="h-3 w-3" /> Show done
                            </>
                          ) : (
                            <>
                              <EyeOff className="h-3 w-3" /> Hide done
                            </>
                          )}
                        </button>
                      )}
                      {viewMode === 'day' && (
                        <button
                          type="button"
                          onClick={() => toggleCollapseDay(activeDayKey)}
                          className="rounded-full border border-[#ECE5DC] bg-[#FAF7F2] px-2.5 py-1 text-[11px] text-[#7E746D] hover:text-[#2E2926]"
                        >
                          Collapse
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Day Progress Bar */}
                  {dayTasksAll.length > 0 && (
                    <div className="mt-3.5">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F1ECE6]">
                        <div
                          className="h-full rounded-full bg-[#7A9A82] transition-all duration-400 ease-out"
                          style={{ width: `${dayPercent}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Tasks List / Empty State */}
                  <div className="mt-4 space-y-2">
                    {visibleTasks.length > 0 ? (
                      <SortableTaskList
                        dayKey={currentDayMeta.key}
                        tasks={visibleTasks}
                        editingTaskId={editingTaskId}
                        onReorder={reorderTasksInDay}
                        renderTask={renderTaskItem}
                      />
                    ) : dayTasksAll.length > 0 && hideCompleted ? (
                      <div className="rounded-2xl border border-dashed border-[#D5E1D8] bg-[#EBF1EC]/50 px-4 py-6 text-center text-xs text-[#5F7B66]">
                        All items for this day are checked off!
                      </div>
                    ) : currentDayMeta.isBufferDay ? (
                      <div className="rounded-2xl border border-dashed border-[#E8C5C8] bg-[#FCF7F8] px-4 py-7 text-center">
                        <Sparkles className="mx-auto mb-2 h-5 w-5 text-[#D49FA5]" />
                        <p className="text-sm font-medium text-[#2E2926]">
                          Unscheduled open buffer day — move any spillover tasks here or take a breather together.
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-dashed border-[#E4DCD4] bg-[#FAF7F2] px-4 py-7 text-center">
                        <p className="font-display text-lg text-[#5C514C]">
                          {currentDayMeta.isWeddingDay
                            ? 'Ready for wedding-day essentials whenever you add them'
                            : 'A clean slate for this day'}
                        </p>
                        <p className="mt-0.5 text-xs text-[#7E746D]">
                          Use the quick box below to add a shared task.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Quick Add Task Form */}
                  <form onSubmit={(e) => handleAddTask(e)} className="mt-4 border-t border-[#F3EEE8] pt-4">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={newTaskTitle}
                        onChange={(e) => setNewTaskTitle(e.target.value)}
                        onFocus={() => setShowAddDetails(true)}
                        placeholder={`+ Add task for ${currentDayMeta.label}...`}
                        className="flex-1 rounded-full border border-[#ECE5DC] bg-[#FAF7F2] px-4 py-2.5 text-sm text-[#2E2926] placeholder-[#9B9089] transition focus:border-[#D49FA5] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#9E5E66] text-white shadow-sm transition hover:bg-[#8B4E56] active:scale-95"
                        aria-label="Add task"
                      >
                        <Plus className="h-5 w-5" />
                      </button>
                    </div>

                    {showAddDetails && (
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-1">
                        <div className="flex flex-wrap items-center gap-1">
                          {TAG_OPTIONS.map((tOpt) => (
                            <button
                              key={tOpt}
                              type="button"
                              onClick={() => setNewTaskTag(tOpt)}
                              className={`rounded-full border px-2 py-0.5 text-[10.5px] font-medium transition ${
                                newTaskTag === tOpt
                                  ? 'border-[#9E5E66] bg-[#FAF0F1] text-[#9E5E66]'
                                  : 'border-[#ECE5DC] bg-white text-[#7E746D]'
                              }`}
                            >
                              {tOpt}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={newTaskNote}
                          onChange={(e) => setNewTaskNote(e.target.value)}
                          placeholder="Optional note..."
                          className="w-full rounded-full border border-[#ECE5DC] bg-white px-3 py-1 text-xs text-[#7E746D] focus:border-[#D49FA5] focus:outline-none sm:w-52"
                        />
                      </div>
                    )}
                  </form>
                </section>

                {/* Collapsible Notes & Messages Card */}
                <section className="overflow-hidden rounded-3xl border border-[#ECE5DC] bg-white shadow-[0_8px_30px_rgba(46,41,38,0.03)]">
                  <button
                    type="button"
                    onClick={() => setNotesOpen((v) => !v)}
                    className="flex w-full items-center justify-between px-5 py-4 text-left sm:px-6"
                  >
                    <div className="flex items-center gap-2">
                      <MessageCircle className="h-4 w-4 text-[#D49FA5]" />
                      <h3 className="font-display text-xl font-semibold text-[#2E2926]">
                        Notes &amp; Messages
                      </h3>
                      {dayNotes.length > 0 && (
                        <span className="rounded-full bg-[#FAF0F1] px-2 py-0.5 text-[10.5px] font-medium text-[#9E5E66]">
                          {dayNotes.length}
                        </span>
                      )}
                    </div>
                    {notesOpen ? (
                      <ChevronDown className="h-4 w-4 text-[#7E746D]" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-[#7E746D]" />
                    )}
                  </button>

                  {notesOpen && (
                    <div className="border-t border-[#F3EEE8] px-5 pb-5 pt-3.5 sm:px-6">
                      <div className="space-y-2.5">
                        {dayNotes.length === 0 ? (
                          <p className="py-1 text-center text-xs italic text-[#9B9089]">
                            No notes yet for {currentDayMeta.label}. Leave a note as {author}.
                          </p>
                        ) : (
                          dayNotes.map((n) => (
                            <div
                              key={n.id}
                              className={`rounded-2xl border p-3.5 ${
                                n.author === 'Mar'
                                  ? 'border-[#EED8DB] bg-[#FCF6F7]'
                                  : 'border-[#DCE6DE] bg-[#F4F8F5]'
                              }`}
                            >
                              {editingNoteId === n.id ? (
                                <div className="space-y-2">
                                  <textarea
                                    value={editingNoteText}
                                    onChange={(e) => setEditingNoteText(e.target.value)}
                                    rows={2}
                                    className="w-full rounded-xl border border-[#ECE5DC] bg-white px-3 py-2 text-xs text-[#2E2926] focus:border-[#D49FA5] focus:outline-none"
                                  />
                                  <div className="flex justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setEditingNoteId(null)}
                                      className="text-xs text-[#7E746D]"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => saveEditNote(n.id)}
                                      className="rounded-full bg-[#2E2926] px-3 py-1 text-xs text-white"
                                    >
                                      Save
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <p className="break-words text-[13.5px] leading-relaxed text-[#2E2926] [text-wrap:pretty]">
                                    {n.text}
                                  </p>
                                  <div className="mt-2 flex items-center justify-between text-[11px] text-[#7E746D]">
                                    <span>
                                      <strong className="font-medium text-[#2E2926]">
                                        {n.author}
                                      </strong>{' '}
                                      · {formatTimeStamp(n.createdAt)}
                                    </span>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingNoteId(n.id);
                                          setEditingNoteText(n.text);
                                        }}
                                        className="rounded p-1 hover:bg-black/5"
                                      >
                                        <Edit3 className="h-3 w-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => deleteNote(n.id)}
                                        className="rounded p-1 hover:bg-[#F8ECEE] hover:text-[#9E5E66]"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    </div>
                                  </div>
                                </>
                              )}
                            </div>
                          ))
                        )}
                      </div>

                      <form onSubmit={handleAddNote} className="mt-3.5 flex gap-2">
                        <input
                          type="text"
                          value={newNoteText}
                          onChange={(e) => setNewNoteText(e.target.value)}
                          placeholder={`Leave a note as ${author}...`}
                          className="flex-1 rounded-full border border-[#ECE5DC] bg-[#FAF7F2] px-4 py-2 text-xs text-[#2E2926] placeholder-[#9B9089] focus:border-[#D49FA5] focus:bg-white focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="rounded-full bg-[#2E2926] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#443C38]"
                        >
                          Post
                        </button>
                      </form>
                    </div>
                  )}
                </section>

                {/* Bottom Day Navigation & Wrap Up Button */}
                {viewMode === 'day' && (
                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        const idx = ALL_DAYS.findIndex((d) => d.key === activeDayKey);
                        if (idx > 0) setActiveDayKey(ALL_DAYS[idx - 1].key);
                      }}
                      disabled={activeDayKey === '2026-12-30'}
                      className="inline-flex items-center gap-1 rounded-full border border-[#ECE5DC] bg-white px-4 py-2.5 text-xs font-medium text-[#7E746D] transition hover:text-[#2E2926] disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Prev
                    </button>

                    <button
                      type="button"
                      onClick={handleWrapUpAndNext}
                      className="inline-flex items-center gap-2 rounded-full bg-[#7A9A82] px-5 py-2.5 text-xs font-medium text-white shadow-sm transition hover:bg-[#6A8A72] active:scale-95"
                    >
                      <span>
                        {activeDayKey === '2027-01-23'
                          ? 'Celebrate Wedding Day!'
                          : 'Wrap Up Day & Go to Next'}
                      </span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </>
            )}
          </main>
        )}

        {/* ================================================================= */}
        {/* VIEW 2: TIMELINE VERTICAL ACCORDION                               */}
        {/* ================================================================= */}
        {viewMode === 'timeline' && (
          <main className="mt-4 space-y-2.5">
            {ALL_DAYS.map((d) => {
              const items = data.tasks.filter((t) => t.dayKey === d.key);
              const done = items.filter((t) => t.completed).length;
              const isCollapsed = Boolean(collapsedDays[d.key]);
              const allDone = items.length > 0 && done === items.length;

              return (
                <div
                  key={d.key}
                  className={`rounded-2xl border bg-white transition ${
                    d.isWeddingDay
                      ? 'border-[#E8C5C8] bg-[#FCF6F7]'
                      : isCollapsed || allDone
                      ? 'border-[#D5E1D8]'
                      : 'border-[#ECE5DC]'
                  }`}
                >
                  <div className="flex items-center justify-between px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleCollapseDay(d.key)}
                      className="flex flex-1 items-center gap-3 text-left"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="h-4 w-4 text-[#7E746D]" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[#7E746D]" />
                      )}
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-xl font-semibold text-[#2E2926]">
                            {d.label}
                          </span>
                          {d.tag && (
                            <span className="rounded-full bg-[#FAF0F1] px-2 py-0.5 text-[10px] font-medium text-[#9E5E66]">
                              {d.tag}
                            </span>
                          )}
                          {(allDone || isCollapsed) && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#EBF1EC] px-2 py-0.5 text-[10px] font-medium text-[#5F7B66]">
                              <Check className="h-2.5 w-2.5" />
                              {allDone ? 'Done' : 'Wrapped'}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#7E746D]">
                          {items.length === 0 ? 'No items yet' : `${done}/${items.length} done`}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveDayKey(d.key);
                        setViewMode('day');
                      }}
                      className="rounded-full border border-[#ECE5DC] bg-[#FAF7F2] px-3 py-1 text-[11px] font-medium text-[#7E746D] hover:bg-[#FAF0F1] hover:text-[#9E5E66]"
                    >
                      Open
                    </button>
                  </div>

                  {!isCollapsed && items.length > 0 && (
                    <div className="space-y-2 border-t border-[#F3EEE8] px-4 py-3">
                      <SortableTaskList
                        dayKey={d.key}
                        tasks={items}
                        editingTaskId={editingTaskId}
                        onReorder={reorderTasksInDay}
                        renderTask={renderTaskItem}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </main>
        )}

        {/* Footer */}
        <footer className="mt-10 text-center text-[11px] text-[#9B9089]">
          Mar&rsquo;s Nur
        </footer>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-[#ECE5DC] bg-white/95 backdrop-blur-md sm:hidden">
        <div className="mx-auto flex max-w-2xl items-center justify-around px-2 py-2">
          <button
            type="button"
            onClick={() => setViewMode('day')}
            className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1 text-[10.5px] font-medium transition ${
              viewMode === 'day' ? 'text-[#9E5E66]' : 'text-[#7E746D]'
            }`}
          >
            <Calendar className="h-4 w-4" />
            Today / Day
          </button>
          <button
            type="button"
            onClick={() => setViewMode('timeline')}
            className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1 text-[10.5px] font-medium transition ${
              viewMode === 'timeline' ? 'text-[#9E5E66]' : 'text-[#7E746D]'
            }`}
          >
            <List className="h-4 w-4" />
            Timeline
          </button>
          <button
            type="button"
            onClick={() => setViewMode('open')}
            className={`relative flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1 text-[10.5px] font-medium transition ${
              viewMode === 'open' ? 'text-[#9E5E66]' : 'text-[#7E746D]'
            }`}
          >
            <Inbox className="h-4 w-4" />
            Open
            {openTasksCount > 0 && (
              <span className="absolute right-[26%] top-0.5 rounded-full bg-[#9E5E66] px-1.5 text-[9px] font-semibold text-white">
                {openTasksCount}
              </span>
            )}
          </button>
        </div>
      </nav>

      {/* Confirmation Modal for Reset */}
      {confirmResetOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rounded-3xl border border-[#ECE5DC] bg-white p-6 text-center shadow-2xl">
            <h3 className="font-display text-2xl font-semibold text-[#2E2926]">
              Reset Mar&rsquo;s Nur plan?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[#7E746D]">
              This will restore the initial shared checklist and notes. Consider exporting a JSON backup first.
            </p>
            <div className="mt-5 flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="rounded-full border border-[#ECE5DC] bg-[#FAF7F2] px-5 py-2 text-xs font-medium text-[#7E746D] hover:text-[#2E2926]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleResetDefaults}
                className="rounded-full bg-[#9E5E66] px-5 py-2 text-xs font-medium text-white hover:bg-[#8B4E56]"
              >
                Yes, reset
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}