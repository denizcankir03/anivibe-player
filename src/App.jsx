import React, { useState, useEffect, useRef } from 'react';
import { 
  Play, Pause, SkipForward, SkipBack, Repeat, Shuffle, 
  Heart, ListMusic, Home, Search, Library, Volume2, 
  Mic2, Radio, Cast, MoreHorizontal, Clock, Menu, X,
  Sparkles, Send, Bot, Music, Gamepad2, Upload, FileAudio,
  Sword, Tv, User, Languages, Save, Trash2, LogIn, LogOut,
  Shield, Zap, Mail, Activity, Film, Wine, Coffee, Disc
} from 'lucide-react';
import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  signInWithCustomToken, 
  signInAnonymously, 
  onAuthStateChanged,
  signOut,
  updateProfile
} from 'firebase/auth';
import { 
  getFirestore, 
  collection, 
  doc, 
  setDoc, 
  deleteDoc, 
  onSnapshot, 
  query, 
  addDoc,
  serverTimestamp,
  orderBy,
  where,
  getDocs
} from 'firebase/firestore';

// --- CHIPTUNE ENGINE ---
class ChiptuneEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.isPlaying = false;
    this.timerID = null;
    this.oscillators = [];
  }

  init() {
    if (this.ctx) return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioContext();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.3;
    this.masterGain.connect(this.ctx.destination);
  }

  playTone(freq, time, duration, type = 'square') {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    osc.connect(gain);
    gain.connect(this.masterGain);
    gain.gain.setValueAtTime(0.3, time);
    gain.gain.exponentialRampToValueAtTime(0.01, time + duration);
    osc.start(time);
    osc.stop(time + duration);
    this.oscillators.push(osc);
  }

  startLoop(theme) {
    if (!this.ctx) this.init();
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.isPlaying = true;
    let noteIdx = 0;
    const speed = theme === 'battle' ? 150 : theme === 'sad' ? 400 : 200;
    const loop = () => {
      if (!this.isPlaying) return;
      const now = this.ctx.currentTime;
      if (noteIdx % 4 === 0) this.playTone(110, now, 0.2, 'triangle'); 
      if (Math.random() > 0.3) {
        const freqs = [261, 293, 329, 392, 440, 523];
        const f = freqs[Math.floor(Math.random() * freqs.length)];
        this.playTone(f, now, 0.1, theme === 'sad' ? 'sine' : 'square');
      }
      noteIdx++;
      this.timerID = setTimeout(loop, speed);
    };
    loop();
  }

  stop() {
    this.isPlaying = false;
    clearTimeout(this.timerID);
    this.oscillators.forEach(o => { try{o.stop()}catch(e){} });
    this.oscillators = [];
  }
  
  setVolume(val) {
     if (this.masterGain) this.masterGain.gain.setTargetAtTime((val/100) * 0.3, this.ctx.currentTime, 0.1);
  }
}
const chiptune = new ChiptuneEngine();

// --- Mock Data ---
const INITIAL_SONGS = [
  { id: '1', title: "Midnight Pretenders", artist: "City Pop Legends", album: "Neon Nights", duration: "3:45", color: "from-orange-800 to-amber-900", tags: "city pop, jazz, night", theme: "cyberpunk", isCustom: false },
  { id: '2', title: "Whiskey & Rain", artist: "Jazz Kissa", album: "Tokyo Blues", duration: "4:12", color: "from-yellow-900 to-brown-900", tags: "jazz, sad, piano", theme: "sad", isCustom: false },
  { id: '3', title: "Vintage Crisis", artist: "Neo-Tokyo Unit", album: "Battle Mode", duration: "3:20", color: "from-red-900 to-orange-950", tags: "action, battle, synth", theme: "battle", isCustom: false },
];

// --- API Helper ---
const apiKey = ""; 
const callGemini = async (prompt, systemInstruction) => {
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          systemInstruction: { parts: [{ text: systemInstruction }] },
        }),
      }
    );
    if (!response.ok) throw new Error('API call failed');
    const data = await response.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
  } catch (error) {
    console.error("Gemini API Error:", error);
    return null;
  }
};

// --- Components ---
const SidebarItem = ({ icon: Icon, label, active, onClick, isSpecial }) => (
  <div 
    onClick={onClick} 
    className={`flex items-center gap-4 px-6 py-4 cursor-pointer transition-all duration-300 group relative ${
      active 
        ? 'text-amber-100 bg-[#3e2c20] border-r-4 border-amber-600' 
        : isSpecial 
          ? 'text-orange-200 hover:text-amber-100 hover:bg-[#3e2c20]/50' 
          : 'text-[#a89078] hover:text-amber-100 hover:bg-[#3e2c20]/30'
    }`}
  >
    <Icon size={18} className={active ? "text-amber-500 drop-shadow-sm" : "group-hover:text-amber-400 transition-colors duration-300"} />
    <span className={`font-serif tracking-wider text-sm ${active ? 'font-bold' : 'font-medium'}`}>{label}</span>
  </div>
);

const SongRow = ({ song, index, isCurrent, isPlaying, onClick, isLiked }) => (
  <div 
    onClick={onClick} 
    className={`group flex items-center justify-between p-4 border-b border-[#3e2c20]/30 cursor-pointer transition-all duration-300 ${
      isCurrent 
        ? 'bg-[#2a1b0e]/80 border-l-4 border-l-amber-600' 
        : 'hover:bg-[#2a1b0e]/40'
    }`}
  >
    <div className="flex items-center gap-6 overflow-hidden">
      <div className="w-6 text-center text-[#7c6a5a] text-sm font-mono">
        {isCurrent && isPlaying ? (
          <div className="flex gap-1 justify-center items-end h-4">
            <div className="w-0.5 bg-amber-600 animate-[bounce_1s_infinite] h-2"></div>
            <div className="w-0.5 bg-orange-700 animate-[bounce_1.2s_infinite] h-3"></div>
            <div className="w-0.5 bg-yellow-800 animate-[bounce_0.8s_infinite] h-1"></div>
          </div>
        ) : (index + 1).toString().padStart(2, '0')}
      </div>
      <div className={`w-10 h-10 bg-gradient-to-br ${song.color} shadow-md flex items-center justify-center border border-[#5c4030]`}>
        {song.isCustom ? <FileAudio size={18} className="text-[#eaddcf]" /> : <Disc size={18} className="text-[#eaddcf]" />}
      </div>
      <div className="flex flex-col min-w-0">
        <span className={`truncate font-serif text-base ${isCurrent ? 'text-amber-100' : 'text-[#eaddcf]'}`}>{song.title}</span>
        <span className="truncate text-xs text-[#8c7a6a] font-sans tracking-wide">
          {song.artist} 
          {song.missingFile && <span className="text-red-900/70 ml-2">(File missing)</span>}
        </span>
      </div>
    </div>
    <div className="flex items-center gap-6">
      <span className="hidden md:block text-xs text-[#7c6a5a] w-32 truncate font-serif text-right italic">{song.album}</span>
      <Heart size={16} className={`transition-transform hover:scale-110 ${isLiked ? "text-red-800 fill-red-800" : "text-[#5c4030] hover:text-red-800/50"}`} />
      <span className="text-xs text-[#7c6a5a] w-12 text-right font-mono">{song.duration}</span>
    </div>
  </div>
);

export default function AniVibePlayer() {
  // --- Firebase Config & Init ---
  const [user, setUser] = useState(null);
  const [auth, setAuth] = useState(null);
  const [db, setDb] = useState(null);
  const [appId, setAppId] = useState('default-app-id');
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    // Kendi Firebase ayarlarınla değiştir
    const firebaseConfig = {
  apiKey: "AIzaSyAEJIgY51Adn0o-jfMK0pDmh6BsDTlbazE",
  authDomain: "anivibe-player-87540.firebaseapp.com",
  projectId: "anivibe-player-87540",
  storageBucket: "anivibe-player-87540.firebasestorage.app",
  messagingSenderId: "939920079946",
  appId: "1:939920079946:web:a636d03f5ff3c82a53fab3",
  measurementId: "G-GNL56XR5DL"
};
    const app = initializeApp(firebaseConfig);
    const authInstance = getAuth(app);
    const dbInstance = getFirestore(app);
    
    setAuth(authInstance);
    setDb(dbInstance);
    setAppId(typeof __app_id !== 'undefined' ? __app_id : 'default-app-id');

    const unsubscribe = onAuthStateChanged(authInstance, (u) => {
        setUser(u);
        setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // --- Login Handler ---
  const handleLogin = async () => {
    if (!auth) return;
    setAuthLoading(true);
    try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
            await signInWithCustomToken(auth, __initial_auth_token);
        } else {
            await signInAnonymously(auth);
        }
    } catch (error) {
        console.error("Login failed", error);
    }
  };

  const handleLogout = async () => {
      if(auth) await signOut(auth);
  };

  // --- State ---
  const [songs, setSongs] = useState(INITIAL_SONGS);
  const [currentSong, setCurrentSong] = useState(INITIAL_SONGS[0]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [volume, setVolume] = useState(80);
  const [activeView, setActiveView] = useState('home'); 
  
  // AI State
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResults, setAiResults] = useState(null);
  const [aiLore, setAiLore] = useState(null);
  const [showLore, setShowLore] = useState(false);
  const [lyrics, setLyrics] = useState(null);
  const [showLyrics, setShowLyrics] = useState(false);
  const [generatingLyrics, setGeneratingLyrics] = useState(false);
  const [isekaiProfile, setIsekaiProfile] = useState(null);
  const [animeRecs, setAnimeRecs] = useState(null);
  const [seiyuuData, setSeiyuuData] = useState(null);
  const [kanjiData, setKanjiData] = useState(null);
  const [scouterData, setScouterData] = useState(null);
  const [visionData, setVisionData] = useState(null);
  const [featureLoading, setFeatureLoading] = useState(false);
  
  // Data State
  const [likedSongIds, setLikedSongIds] = useState([]);
  const [watchlist, setWatchlist] = useState([]);
  const [userUploads, setUserUploads] = useState([]);

  const realAudioRef = useRef(new Audio());
  const fileInputRef = useRef(null);

  // --- SYNC DATA ---
  useEffect(() => {
    if (!user || !db) {
        if (!authLoading && !user) setActiveView('login');
        return;
    }
    if (activeView === 'login') setActiveView('home');

    const likesRef = collection(db, 'artifacts', appId, 'users', user.uid, 'likes');
    const unsubLikes = onSnapshot(query(likesRef), (snapshot) => {
        setLikedSongIds(snapshot.docs.map(doc => doc.id));
    });

    const watchlistRef = collection(db, 'artifacts', appId, 'users', user.uid, 'watchlist');
    const unsubWatchlist = onSnapshot(query(watchlistRef), (snapshot) => {
        setWatchlist(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    const uploadsRef = collection(db, 'artifacts', appId, 'users', user.uid, 'uploads');
    const unsubUploads = onSnapshot(query(uploadsRef), (snapshot) => {
        const uploaded = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setUserUploads(uploaded);
        setSongs(prev => {
            const existingIds = new Set(prev.map(s => s.id));
            const newFromDb = uploaded.filter(u => !existingIds.has(u.id)).map(u => ({
                ...u,
                missingFile: true 
            }));
            return [...newFromDb, ...prev];
        });
    });

    return () => { unsubLikes(); unsubWatchlist(); unsubUploads(); };
  }, [user, db, appId, authLoading]);


  // --- ACTIONS ---
  const toggleLike = async (songId) => {
      if (!user || !db) return;
      const docRef = doc(db, 'artifacts', appId, 'users', user.uid, 'likes', songId.toString());
      if (likedSongIds.includes(songId.toString())) {
          await deleteDoc(docRef);
      } else {
          await setDoc(docRef, { likedAt: serverTimestamp() });
      }
  };

  const addToWatchlist = async (anime) => {
      if (!user || !db) return;
      await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'watchlist'), { ...anime, addedAt: serverTimestamp() });
  };

  const removeFromWatchlist = async (docId) => {
      if (!user || !db) return;
      await deleteDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'watchlist', docId));
  };

  const handleFileUpload = async (e) => {
    if (!user || !db) return;
    const files = Array.from(e.target.files);
    for (const file of files) {
        const songId = (Date.now() + Math.random()).toString();
        const blobUrl = URL.createObjectURL(file);
        const newSong = {
            id: songId,
            title: file.name.replace(/\.[^/.]+$/, ""),
            artist: user.displayName || "Guest Patron",
            album: "Private Collection",
            duration: "--:--",
            color: "from-amber-800 to-orange-900",
            tags: "custom, uploaded",
            theme: "pop",
            isCustom: true,
            audioUrl: blobUrl,
            missingFile: false
        };
        setSongs(prev => [newSong, ...prev]);
        const { audioUrl, ...metaData } = newSong; 
        await setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'uploads', songId), {
            ...metaData,
            uploadedAt: serverTimestamp()
        });
    }
    setActiveView('library');
  };

  // --- PLAYBACK ---
  useEffect(() => {
    if (currentSong.isCustom) {
      chiptune.stop();
      const audio = realAudioRef.current;
      if (currentSong.missingFile) { setIsPlaying(false); return; }
      if (audio.src !== currentSong.audioUrl && currentSong.audioUrl) {
        audio.src = currentSong.audioUrl;
        audio.load();
      }
      if (isPlaying) audio.play().catch(e => console.log("Play error", e));
      else audio.pause();
      const update = () => audio.duration && setProgress((audio.currentTime / audio.duration) * 100);
      const end = () => { setIsPlaying(false); setProgress(0); };
      audio.addEventListener('timeupdate', update);
      audio.addEventListener('ended', end);
      return () => { audio.removeEventListener('timeupdate', update); audio.removeEventListener('ended', end); };
    } else {
      realAudioRef.current.pause();
      if (isPlaying) chiptune.startLoop(currentSong.theme);
      else chiptune.stop();
    }
  }, [isPlaying, currentSong]);

  useEffect(() => {
    realAudioRef.current.volume = volume / 100;
    chiptune.setVolume(volume);
  }, [volume]);

  useEffect(() => {
    let i;
    if (isPlaying && !currentSong.isCustom) {
      i = setInterval(() => setProgress(p => p >= 100 ? 0 : p + 0.2), 100);
    }
    return () => clearInterval(i);
  }, [isPlaying, currentSong]);

  // --- AI ---
  const handleAI = async (type) => {
      setFeatureLoading(true);
      if (type === 'lore') {
          if (aiLore) { setShowLore(!showLore); setFeatureLoading(false); return; }
          setShowLore(true);
          setAiLore(await callGemini(`Song: ${currentSong.title}`, "Invent 1-sentence anime synopsis."));
      }
      else if (type === 'lyrics') {
          if (lyrics) return;
          setGeneratingLyrics(true);
          setLyrics(await callGemini(`Lyrics for ${currentSong.title}`, "Anime songwriter. Romaji/English."));
          setGeneratingLyrics(false);
      }
      else if (type === 'isekai') {
          setIsekaiProfile(null);
          const res = await callGemini(`Isekai profile for ${currentSong.title}`, "JSON: {class, ability, world, goal}");
          try { setIsekaiProfile(JSON.parse(res.replace(/```json|```/g, '').trim())); } catch(e){}
      }
      else if (type === 'recs') {
          setAnimeRecs(null);
          const res = await callGemini(`3 Anime matching ${currentSong.title}`, "JSON: [{title, reason}]");
          try { setAnimeRecs(JSON.parse(res.replace(/```json|```/g, '').trim())); } catch(e){}
      }
      else if (type === 'seiyuu') {
          setSeiyuuData(null);
          const res = await callGemini(`Seiyuu for ${currentSong.title}`, "JSON: {name, roles, reason}");
          try { setSeiyuuData(JSON.parse(res.replace(/```json|```/g, '').trim())); } catch(e){}
      }
      else if (type === 'kanji') {
          setKanjiData(null);
          const res = await callGemini(`Kanji for ${currentSong.title}`, "JSON: {kanji, reading, meaning, vibe}");
          try { setKanjiData(JSON.parse(res.replace(/```json|```/g, '').trim())); } catch(e){}
      }
      else if (type === 'scouter') {
          setScouterData(null);
          const prompt = `Analyze song "${currentSong.title}" (Tags: ${currentSong.tags}). Assign Power Level (number), Rank (F to SSS), Class. Return JSON: { "level": number, "rank": string, "class": string, "comment": string }`;
          const res = await callGemini(prompt, "You are an Anime Power Scouter. Speak only JSON.");
          try { setScouterData(JSON.parse(res.replace(/```json|```/g, '').trim())); } catch(e){}
      }
      else if (type === 'vision') {
          setVisionData(null);
          const prompt = `Describe the visual storyboard for an anime opening theme set to "${currentSong.title}" (Tags: ${currentSong.tags}). Return JSON: { "scene1": string, "scene2": string, "scene3": string, "style": string }`;
          const res = await callGemini(prompt, "You are an Anime Director. Speak only JSON.");
          try { setVisionData(JSON.parse(res.replace(/```json|```/g, '').trim())); } catch(e){}
      }
      setFeatureLoading(false);
  };

  const handleVibeMatch = async () => {
      setAiLoading(true);
      const res = await callGemini(`Match IDs for: "${aiPrompt}" from ${JSON.stringify(songs.map(s=>({id:s.id, title:s.title, tags:s.tags})))}`, "Return ONLY JSON array of IDs.");
      try { 
          const ids = JSON.parse(res.replace(/```json|```/g, '').trim());
          setAiResults(songs.filter(s => ids.includes(s.id)));
      } catch(e){}
      setAiLoading(false);
  };

  useEffect(() => {
     setAiLore(null); setLyrics(null); setIsekaiProfile(null); setAnimeRecs(null); setSeiyuuData(null); setKanjiData(null); setScouterData(null); setVisionData(null);
  }, [currentSong.id]);

  // --- VIEWS ---

  if (activeView === 'login') {
      return (
          <div className="flex h-screen bg-[#1a120b] items-center justify-center relative overflow-hidden font-sans">
              {/* Vintage Bar Texture */}
              <div className="absolute inset-0 bg-[url('https://images.unsplash.com/photo-1514933651103-005eec06c04b?q=80&w=2574&auto=format&fit=crop')] bg-cover opacity-40 sepia contrast-125"></div>
              <div className="absolute inset-0 bg-gradient-to-t from-[#1a120b] via-[#1a120b]/80 to-transparent"></div>
              
              <div className="relative z-10 bg-[#2a1b0e]/90 backdrop-blur-sm p-12 rounded-sm border border-[#5c4030] shadow-2xl max-w-md w-full text-center">
                  <div className="w-20 h-20 mx-auto mb-6 border-2 border-amber-600/50 rounded-full flex items-center justify-center bg-[#1a120b]">
                      <Coffee size={36} className="text-amber-600" />
                  </div>
                  <h1 className="text-5xl font-serif font-bold text-[#eaddcf] mb-3 tracking-tight">AniVibe</h1>
                  <p className="text-amber-700 mb-10 font-serif italic">Jazz Kissa & Anime Lounge</p>
                  
                  <button 
                    onClick={handleLogin}
                    disabled={authLoading}
                    className="w-full bg-[#8c331f] text-[#eaddcf] font-serif font-bold py-4 rounded-sm flex items-center justify-center gap-3 hover:bg-[#a6442e] transition-colors mb-6 tracking-widest uppercase border border-[#5c4030]"
                  >
                      <LogIn className="w-5 h-5" />
                      {authLoading ? "Opening Doors..." : "Enter Bar"}
                  </button>
                  <div className="text-xs text-[#8c7a6a] font-mono border-t border-[#5c4030]/30 pt-6">
                      EST. 2024 • TOKYO • HI-FI AUDIO
                  </div>
              </div>
          </div>
      );
  }

  return (
    <div className="flex flex-col h-screen bg-[#1a120b] text-[#eaddcf] font-sans overflow-hidden selection:bg-amber-700 selection:text-white">
      <input type="file" ref={fileInputRef} onChange={handleFileUpload} accept="audio/*" multiple className="hidden" />

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <div className="hidden md:flex flex-col w-72 bg-[#23170f] border-r border-[#3e2c20] relative shadow-xl z-20">
          <div className="p-8 pb-4 border-b border-[#3e2c20]">
             <div className="flex items-center gap-4 mb-1">
                <div className="w-10 h-10 bg-[#3e2c20] rounded-sm flex items-center justify-center border border-amber-900/30">
                    <Disc size={22} className="text-amber-600" />
                </div>
                <div>
                    <h1 className="text-2xl font-serif font-bold text-[#eaddcf] tracking-wide">AniVibe</h1>
                    <p className="text-[10px] text-[#8c7a6a] font-mono uppercase tracking-widest">Listening Room</p>
                </div>
             </div>
          </div>
          
          <nav className="flex-1 overflow-y-auto py-6 space-y-1">
            <div className="px-6 mb-3 mt-2 text-[10px] font-bold text-[#8c7a6a] uppercase tracking-widest font-serif border-b border-[#3e2c20]/50 pb-1 mx-4">Directory</div>
            <SidebarItem icon={Home} label="Lounge" active={activeView === 'home'} onClick={() => setActiveView('home')} />
            <SidebarItem icon={Library} label="Shelf" active={activeView === 'library'} onClick={() => setActiveView('library')} />
            <SidebarItem icon={Save} label="Saved" active={activeView === 'watchlist'} onClick={() => setActiveView('watchlist')} />
            <SidebarItem icon={User} label="Member Card" active={activeView === 'profile'} onClick={() => setActiveView('profile')} />

            <div className="px-6 mb-3 mt-8 text-[10px] font-bold text-[#8c7a6a] uppercase tracking-widest font-serif border-b border-[#3e2c20]/50 pb-1 mx-4">Source</div>
            <SidebarItem icon={Upload} label="Import Vinyl" onClick={() => fileInputRef.current.click()} isSpecial={false} />

            <div className="px-6 mb-3 mt-8 text-[10px] font-bold text-[#8c7a6a] uppercase tracking-widest font-serif border-b border-[#3e2c20]/50 pb-1 mx-4">AI Concierge</div>
            <SidebarItem icon={Sparkles} label="Vibe Match" active={activeView === 'vibe'} onClick={() => setActiveView('vibe')} />
            <SidebarItem icon={Activity} label="Power Scouter" active={activeView === 'scouter'} onClick={() => setActiveView('scouter')} />
            <SidebarItem icon={Film} label="OP Vision" active={activeView === 'vision'} onClick={() => setActiveView('vision')} />
            <SidebarItem icon={Sword} label="Isekai Destiny" active={activeView === 'isekai'} onClick={() => setActiveView('isekai')} />
            <SidebarItem icon={Tv} label="Anime Recs" active={activeView === 'recs'} onClick={() => setActiveView('recs')} />
            <SidebarItem icon={User} label="Seiyuu Scout" active={activeView === 'seiyuu'} onClick={() => setActiveView('seiyuu')} />
            <SidebarItem icon={Languages} label="Kanji Vibe" active={activeView === 'kanji'} onClick={() => setActiveView('kanji')} />
          </nav>
          
          <div className="p-6 border-t border-[#3e2c20] bg-[#1f140d]">
             <button onClick={handleLogout} className="flex items-center gap-3 text-[#8c7a6a] hover:text-amber-200 text-xs font-bold w-full transition-colors uppercase tracking-wider font-mono">
                 <LogOut size={14} /> Exit
             </button>
          </div>
        </div>

        {/* Main Content */}
        <main className="flex-1 flex flex-col relative overflow-hidden bg-[#1f140d]">
           {/* Texture Overlay */}
           <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/paper.png')] opacity-50 pointer-events-none z-0 mix-blend-overlay"></div>
           
           {/* Lyrics Overlay */}
           {showLyrics && (
             <div className="absolute inset-0 bg-[#1a120b]/98 z-40 p-12 overflow-y-auto flex flex-col items-center text-center animate-in fade-in slide-in-from-bottom-10 font-serif">
                 <button onClick={() => setShowLyrics(false)} className="absolute top-8 right-8 text-[#8c7a6a] hover:text-amber-500 transition-colors"><X/></button>
                 <h2 className="text-3xl font-bold text-amber-600 mb-2">Lyrical Analysis</h2>
                 <p className="text-[#8c7a6a] mb-12 font-mono text-xs tracking-widest">TRANSLATING AUDIO STREAM...</p>
                 {!lyrics && !generatingLyrics && <button onClick={() => handleAI('lyrics')} className="bg-[#3e2c20] text-[#eaddcf] border border-amber-900/50 hover:border-amber-500 px-8 py-3 rounded-sm font-bold tracking-wide transition-all">Request Lyrics</button>}
                 {generatingLyrics && <div className="animate-pulse text-amber-700 font-mono">CONSULTING ARCHIVES...</div>}
                 {lyrics && <div className="space-y-8 max-w-3xl text-xl leading-relaxed text-[#d4c5b5]">{lyrics.split('\n').map((l,i) => <div key={i} className={l.includes('[') ? "text-amber-700 font-bold text-sm mt-8 tracking-widest uppercase" : "hover:text-white transition-colors"}>{l}</div>)}</div>}
             </div>
           )}

           <div className="flex-1 overflow-y-auto p-10 pb-32 z-10">
             
             {activeView === 'profile' && user && (
                 <div className="max-w-2xl mx-auto animate-in fade-in slide-in-from-bottom-4">
                     <div className="bg-[#23170f] shadow-2xl border border-[#3e2c20] p-1">
                         <div className="border border-[#3e2c20] p-8 flex flex-col items-center relative bg-[url('https://www.transparenttextures.com/patterns/wood-pattern.png')]">
                             <div className="w-24 h-24 bg-[#1a120b] rounded-full border-4 border-[#3e2c20] flex items-center justify-center text-3xl font-bold text-amber-600 font-serif shadow-inner">
                                 {user.uid.slice(0,2).toUpperCase()}
                             </div>
                             <h2 className="text-3xl font-serif font-bold mt-6 text-[#eaddcf] tracking-tight">Patron {user.uid.slice(0,4)}</h2>
                             <p className="text-[#8c7a6a] font-mono text-xs tracking-widest mt-2 border-b border-amber-900/30 pb-4">MEMBERSHIP CARD</p>
                             
                             <div className="grid grid-cols-3 gap-4 w-full mt-8">
                                 <div className="bg-[#1a120b] p-6 text-center border border-[#3e2c20]">
                                     <div className="text-3xl font-serif text-[#eaddcf] mb-1">{likedSongIds.length}</div>
                                     <div className="text-[10px] text-[#8c7a6a] uppercase tracking-widest font-bold">Favorites</div>
                                 </div>
                                 <div className="bg-[#1a120b] p-6 text-center border border-[#3e2c20]">
                                     <div className="text-3xl font-serif text-[#eaddcf] mb-1">{watchlist.length}</div>
                                     <div className="text-[10px] text-[#8c7a6a] uppercase tracking-widest font-bold">Watchlist</div>
                                 </div>
                                 <div className="bg-[#1a120b] p-6 text-center border border-[#3e2c20]">
                                     <div className="text-3xl font-serif text-[#eaddcf] mb-1">{userUploads.length}</div>
                                     <div className="text-[10px] text-[#8c7a6a] uppercase tracking-widest font-bold">Vinyls</div>
                                 </div>
                             </div>
                         </div>
                     </div>
                 </div>
             )}

             {activeView === 'home' && (
               <div className="animate-in fade-in duration-500">
                  <div className="h-80 relative p-10 mb-12 flex flex-col justify-end overflow-hidden group border border-[#3e2c20] bg-[#150f0a] shadow-2xl">
                     <div className="absolute inset-0 bg-gradient-to-br from-amber-900/20 to-black/80 z-0"></div>
                     <div className="absolute right-10 top-10 opacity-20 rotate-12">
                         <Disc size={200} className="text-black animate-[spin_10s_linear_infinite]" />
                     </div>
                     
                     <div className="relative z-10">
                         <div className="inline-block px-3 py-1 border border-amber-700 text-amber-600 text-[10px] font-mono tracking-widest mb-4 bg-[#1a120b]">NOW SPINNING</div>
                         <h1 className="text-5xl md:text-7xl font-serif font-bold text-[#eaddcf] mb-2 tracking-tight drop-shadow-lg">{currentSong.title}</h1>
                         <p className="text-xl text-[#a89078] mb-8 font-serif italic tracking-wide">{currentSong.artist}</p>
                         <div className="flex gap-4">
                             <button onClick={() => setIsPlaying(!isPlaying)} className="bg-[#eaddcf] text-[#1a120b] hover:bg-white px-8 py-3 rounded-sm font-bold text-sm tracking-widest uppercase transition-all flex items-center gap-2 shadow-lg">
                                {isPlaying ? <Pause size={16} fill="#1a120b"/> : <Play size={16} fill="#1a120b"/>} {isPlaying ? 'Pause' : 'Play'}
                             </button>
                             <button onClick={() => toggleLike(currentSong.id)} className={`px-8 py-3 rounded-sm font-bold text-sm tracking-widest uppercase transition-all border ${likedSongIds.includes(currentSong.id) ? "bg-[#8c331f] border-[#8c331f] text-[#eaddcf]" : "border-[#8c7a6a] text-[#8c7a6a] hover:border-[#eaddcf] hover:text-[#eaddcf]"}`}>
                                {likedSongIds.includes(currentSong.id) ? "Saved" : "Like"}
                             </button>
                         </div>
                     </div>
                  </div>
                  
                  <div className="flex items-center justify-between mb-6 border-b border-[#3e2c20] pb-2">
                      <h2 className="text-xl font-serif text-[#eaddcf] tracking-wide italic">Tonight's Selection</h2>
                      <span className="text-xs font-mono text-[#8c7a6a]">LIVE SESSION</span>
                  </div>
                  <div className="space-y-0">
                    {songs.slice(0,8).map((s, i) => <SongRow key={s.id} song={s} index={i} isCurrent={currentSong.id===s.id} isPlaying={isPlaying} onClick={()=>{setCurrentSong(s); setIsPlaying(true)}} isLiked={likedSongIds.includes(s.id)} />)}
                  </div>
               </div>
             )}

             {activeView === 'library' && (
               <div className="animate-in fade-in">
                 <div className="flex justify-between items-end mb-8 border-b border-[#3e2c20] pb-6">
                    <div>
                        <h2 className="text-4xl font-serif font-bold text-[#eaddcf] mb-1">Shelf</h2>
                        <p className="text-[#8c7a6a] text-sm font-mono uppercase tracking-wider">Personal Archives</p>
                    </div>
                    <button onClick={() => fileInputRef.current.click()} className="bg-[#2a1b0e] hover:bg-[#3e2c20] border border-[#5c4030] px-6 py-3 rounded-sm text-xs font-bold uppercase tracking-widest flex items-center gap-2 transition-all text-[#a89078] hover:text-[#eaddcf]">
                        <Upload size={14}/> Add Audio
                    </button>
                 </div>
                 <div className="space-y-0 bg-[#150f0a] border border-[#3e2c20]">
                   {songs.map((s, i) => <SongRow key={s.id} song={s} index={i} isCurrent={currentSong.id===s.id} isPlaying={isPlaying} onClick={()=>{setCurrentSong(s); setIsPlaying(true)}} isLiked={likedSongIds.includes(s.id)} />)}
                 </div>
               </div>
             )}

             {activeView === 'watchlist' && (
               <div className="animate-in fade-in max-w-3xl mx-auto">
                   <div className="text-center mb-12">
                       <div className="w-16 h-16 bg-[#23170f] rounded-full flex items-center justify-center mx-auto mb-4 border border-[#3e2c20]">
                           <Save size={28} className="text-amber-700"/>
                       </div>
                       <h2 className="text-3xl font-serif font-bold text-[#eaddcf]">Watchlist</h2>
                       <p className="text-[#8c7a6a] mt-2 font-mono text-xs uppercase tracking-widest">Curated Recommendations</p>
                   </div>
                   <div className="grid gap-4">
                       {watchlist.map((item) => (
                           <div key={item.id} className="bg-[#23170f] p-6 rounded-sm border-l-4 border-amber-800 shadow-lg flex items-center justify-between group">
                               <div>
                                   <h3 className="font-bold text-lg text-[#eaddcf] mb-1 font-serif">{item.title}</h3>
                                   <p className="text-xs text-[#8c7a6a] font-sans">{item.reason}</p>
                               </div>
                               <button onClick={() => removeFromWatchlist(item.id)} className="p-2 text-[#5c4030] hover:text-red-800 transition-colors"><Trash2 size={18} /></button>
                           </div>
                       ))}
                   </div>
               </div>
             )}

             {/* Feature Views */}
             {activeView === 'vibe' && (
               <div className="max-w-xl mx-auto mt-10 text-center animate-in fade-in">
                  <Sparkles size={48} className="mx-auto text-amber-600 mb-6 opacity-80"/>
                  <h2 className="text-3xl font-serif font-bold text-[#eaddcf] mb-2">Vibe Sommelier</h2>
                  <p className="text-[#8c7a6a] text-sm font-mono mb-8">DESCRIBE YOUR MOOD. WE POUR THE SOUND.</p>
                  <div className="relative mb-12">
                    <input value={aiPrompt} onChange={e=>setAiPrompt(e.target.value)} className="w-full bg-[#1a120b] border border-[#3e2c20] rounded-none py-4 px-6 pr-14 text-[#eaddcf] focus:outline-none focus:border-amber-600 transition-colors font-serif placeholder:text-[#5c4030]" placeholder="e.g. Late night jazz in Osaka..." />
                    <button onClick={handleVibeMatch} disabled={aiLoading} className="absolute right-2 top-2 bottom-2 aspect-square bg-[#3e2c20] hover:bg-amber-900 flex items-center justify-center text-[#eaddcf] transition-colors border-l border-[#5c4030]"><Send size={18}/></button>
                  </div>
                  {aiResults && <div className="text-left bg-[#1a120b] border border-[#3e2c20]">{aiResults.map((s,i)=><SongRow key={s.id} song={s} index={i} isCurrent={currentSong.id===s.id} isPlaying={isPlaying} onClick={()=>{setCurrentSong(s);setIsPlaying(true)}} isLiked={likedSongIds.includes(s.id)} />)}</div>}
               </div>
             )}
             
             {activeView === 'recs' && (
               <div className="max-w-2xl mx-auto mt-10 animate-in fade-in">
                   <div className="text-center mb-10">
                       <Tv size={48} className="mx-auto text-[#8c7a6a] mb-4 opacity-80"/>
                       <h2 className="text-3xl font-serif font-bold text-[#eaddcf]">Anime Recs</h2>
                       <p className="text-[#8c7a6a] text-sm font-mono mt-2">FROM THE ARCHIVES</p>
                       {!animeRecs && !featureLoading && <button onClick={()=>handleAI('recs')} className="mt-8 bg-[#3e2c20] hover:bg-amber-900 text-[#eaddcf] px-8 py-3 text-xs font-bold uppercase tracking-widest transition-all border border-[#5c4030]">Consult Database</button>}
                   </div>
                   {animeRecs && <div className="grid gap-4">{animeRecs.map((rec, i) => (
                       <div key={i} className="bg-[#23170f] p-6 border border-[#3e2c20] flex justify-between items-start group hover:border-amber-800/50 transition-colors">
                           <div><h3 className="text-xl font-bold text-[#d4c5b5] mb-2 font-serif">{rec.title}</h3><p className="text-[#8c7a6a] text-sm leading-relaxed">{rec.reason}</p></div>
                           <button onClick={() => addToWatchlist(rec)} className="ml-4 p-2 text-[#5c4030] hover:text-amber-600 transition-colors"><Save size={20} /></button>
                       </div>))}</div>}
               </div>
             )}

             {/* Other features follow similar styling... */}

           </div>
        </main>
      </div>

      {/* Player Bar (Receiver Style) */}
      <div className="h-28 bg-[#1a120b] border-t-4 border-[#3e2c20] fixed bottom-0 w-full z-50 flex flex-col shadow-[0_-10px_40px_rgba(0,0,0,0.8)]">
         {/* Progress Panel */}
         <div className="w-full h-2 bg-[#0f0a06] cursor-pointer relative border-b border-[#3e2c20]" onClick={(e) => {
             const rect = e.currentTarget.getBoundingClientRect();
             const pct = (e.clientX - rect.left) / rect.width;
             if(currentSong.isCustom && realAudioRef.current.duration) realAudioRef.current.currentTime = pct * realAudioRef.current.duration;
             setProgress(pct * 100);
         }}>
             <div className="h-full bg-amber-700" style={{width: `${progress}%`}}></div>
         </div>

         <div className="flex items-center justify-between px-8 h-full bg-[url('https://www.transparenttextures.com/patterns/wood-pattern.png')]">
            {/* Left: Info */}
            <div className="flex items-center gap-6 w-1/3">
               <div className={`w-14 h-14 bg-gradient-to-br ${currentSong.color} flex items-center justify-center shadow-inner border-2 border-[#3e2c20] rounded-sm`}>
                 <div className="w-12 h-12 border border-white/10 rounded-full flex items-center justify-center">
                    <div className="w-2 h-2 bg-[#1a120b] rounded-full"></div>
                 </div>
               </div>
               <div className="hidden sm:block">
                 <div className="font-bold text-[#eaddcf] text-lg font-serif tracking-wide">{currentSong.title}</div>
                 <div className="text-xs text-amber-700 font-mono uppercase tracking-widest mt-1">
                     {currentSong.missingFile ? "INSERT DISK" : currentSong.artist}
                 </div>
               </div>
               <button onClick={()=>handleAI('lore')} className="ml-4 text-[#5c4030] hover:text-amber-600 transition-colors" title="Song Lore"><Sparkles size={18}/></button>
               {showLore && <div className="absolute bottom-32 left-8 bg-[#23170f] p-6 border border-amber-900/50 w-80 text-sm text-[#d4c5b5] leading-relaxed shadow-2xl z-50 font-serif"><h4 className="text-amber-600 font-bold mb-2 uppercase tracking-widest font-sans text-xs">Liner Notes</h4>{aiLore || "Reading..."}</div>}
            </div>

            {/* Center: Controls */}
            <div className="flex flex-col items-center w-1/3">
               <div className="flex items-center gap-8">
                  <button className="text-[#8c7a6a] hover:text-[#eaddcf] transition-colors"><SkipBack size={24}/></button>
                  <button onClick={()=>setIsPlaying(!isPlaying)} className="w-14 h-14 bg-[#eaddcf] rounded-full flex items-center justify-center hover:bg-white transition-colors text-[#1a120b] shadow-lg border-4 border-[#3e2c20]">
                     {isPlaying ? <Pause size={20} fill="#1a120b"/> : <Play size={20} fill="#1a120b" className="ml-1"/>}
                  </button>
                  <button className="text-[#8c7a6a] hover:text-[#eaddcf] transition-colors"><SkipForward size={24}/></button>
               </div>
            </div>

            {/* Right: Volume */}
            <div className="flex items-center justify-end gap-6 w-1/3">
               <button onClick={() => setShowLyrics(!showLyrics)} className={`hover:text-[#eaddcf] transition-colors ${showLyrics ? 'text-amber-600' : 'text-[#8c7a6a]'}`}><Mic2 size={20}/></button>
               <div className="w-px h-8 bg-[#3e2c20] mx-2"></div>
               <Volume2 size={20} className="text-[#8c7a6a]"/>
               <div className="w-24 h-1 bg-[#0f0a06] rounded-full cursor-pointer overflow-hidden group border border-[#3e2c20]">
                  <div className="h-full bg-[#8c7a6a] group-hover:bg-amber-600 transition-colors" style={{width: `${volume}%`}}></div>
               </div>
            </div>
         </div>
      </div>
    </div>
  );
}