import { useEffect, useRef, useState } from 'react';
import { formatMoney } from '../../shared/format';
import type { CategoryBreakdownItem, Currency, Language } from '../../shared/types';

export type CatMood = 'happy' | 'cozy' | 'worried';
export type CatBreed = 'calico' | 'oren' | 'tuxedo' | 'siam';
export type CatAccessory = 'none' | 'ribbon' | 'strawberry' | 'glasses';

const BREED_STYLES: Record<CatBreed, { body: string; earInner: string; stripe: string; label: string }> = {
  calico: { body: '#FFFDFB', earInner: '#FFA6BC', stripe: '#F4B27A', label: 'Calico' },
  oren: { body: '#FFD59E', earInner: '#FF9EB6', stripe: '#E07A2F', label: 'Oren' },
  tuxedo: { body: '#49424E', earInner: '#FF9EB6', stripe: '#FFFDFB', label: 'Tuxedo' },
  siam: { body: '#F7E9D7', earInner: '#8D6E63', stripe: '#6D4C41', label: 'Siam' },
};

const ACCESSORY_LABELS: Record<CatAccessory, string> = {
  none: 'Polos',
  ribbon: 'Pita',
  strawberry: 'Stroberi',
  glasses: 'Kacamata',
};

/** Crisp Kawaii Cat Paw SVG icon */
export function KawaiiPawIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <ellipse cx="6.2" cy="9.2" rx="2.1" ry="2.6" transform="rotate(-16 6.2 9.2)" />
      <ellipse cx="10.2" cy="6.6" rx="2.1" ry="2.7" transform="rotate(-5 10.2 6.6)" />
      <ellipse cx="14.5" cy="6.8" rx="2.1" ry="2.7" transform="rotate(8 14.5 6.8)" />
      <ellipse cx="18.1" cy="9.7" rx="2.0" ry="2.5" transform="rotate(20 18.1 9.7)" />
      <path d="M12 11.4c-3.1 0-5.6 2.2-5.6 4.7 0 1.8 1.5 3.1 3.3 3.1 1 0 1.7-.4 2.3-.4s1.3.4 2.3.4c1.8 0 3.3-1.3 3.3-3.1 0-2.5-2.5-4.7-5.6-4.7Z" />
    </svg>
  );
}

/** Cute chubby calico kitten resting on the top edge of hero or login card */
export function KawaiiSleepingCat({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 116 64" className={className} fill="none" aria-hidden="true">
      {/* Gently wagging tail */}
      <g className="animate-kawaii-tail">
        <path
          d="M18 44 C7 42, 7 29, 17 31"
          stroke="#4A302B"
          strokeWidth="3.6"
          strokeLinecap="round"
        />
        <circle cx="15" cy="31" r="2.2" fill="#F8C28D" />
      </g>
      {/* Chubby cream-white body */}
      <path
        d="M22 50 C20 31, 28 19, 44 19 L70 19 C86 19, 94 31, 92 50 Z"
        fill="#FFFDFB"
        stroke="#4A302B"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      {/* Left ear */}
      <path
        d="M29 23 L27 8 L41 18 Z"
        fill="#FFFDFB"
        stroke="#4A302B"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <path d="M31 19 L30 12.5 L37.5 17 Z" fill="#FFA6BC" />
      {/* Right ear */}
      <path
        d="M85 23 L87 8 L73 18 Z"
        fill="#FFFDFB"
        stroke="#4A302B"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <path d="M83 19 L84 12.5 L76.5 17 Z" fill="#FFA6BC" />
      {/* Soft caramel & sakura patches */}
      <path d="M49 19 C54 25.5, 62 25.5, 67 19 Z" fill="#F8C28D" />
      <circle cx="80" cy="31" r="4.5" fill="#F8C28D" opacity="0.6" />
      {/* Happy closed eyes */}
      <path d="M38 34 Q42 30 46 34" stroke="#4A302B" strokeWidth="2.8" strokeLinecap="round" />
      <path d="M68 34 Q72 30 76 34" stroke="#4A302B" strokeWidth="2.8" strokeLinecap="round" />
      {/* Rosy pink cheeks */}
      <ellipse cx="34.5" cy="39" rx="4.8" ry="2.9" fill="#FF9EB6" opacity="0.85" />
      <ellipse cx="79.5" cy="39" rx="4.8" ry="2.9" fill="#FF9EB6" opacity="0.85" />
      {/* Tiny w-mouth */}
      <path
        d="M53 37 Q55 40 57 37 Q59 40 61 37"
        stroke="#4A302B"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* Little collar & golden bell */}
      <path d="M45 47 Q57 51 69 47" stroke="#FF6B8B" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="57" cy="50" r="3.4" fill="#FFD166" stroke="#4A302B" strokeWidth="2" />
      {/* Chubby paws resting on edge */}
      <ellipse cx="37" cy="51" rx="6.8" ry="4.5" fill="#FFFDFB" stroke="#4A302B" strokeWidth="3" />
      <ellipse cx="77" cy="51" rx="6.8" ry="4.5" fill="#FFFDFB" stroke="#4A302B" strokeWidth="3" />
    </svg>
  );
}

const PET_LINES_ID = [
  'Purr~ Makasih udah dielus! Dompetmu tetap aman ya!',
  'Meow! Hebat, rajin nyatet keuangan hari ini!',
  'Nyaa~ Sisihin sedikit buat tabungan ikan tuna!',
  'Purr~ Cek anggaran dulu sebelum jajan boba ya!',
  'Meow! Pelan-pelan jadi sultan bareng Meo!',
];

const PET_LINES_EN = [
  'Purr~ Thanks for the pets! Your wallet looks cozy!',
  'Meow! Great job tracking your spending today!',
  'Nyaa~ Save a little treat for your future self!',
  'Purr~ Let us check budgets before snack time!',
  'Meow! Tiny savings grow into big cat naps!',
];

const MOOD_DEFAULT_ID: Record<CatMood, string> = {
  happy: 'Purr~ Cashflow kamu lagi surplus! Keren banget!',
  cozy: 'Meow~ Yuk catat transaksi hari ini biar rapi!',
  worried: 'Meow?! Pengeluaran lagi tinggi nih, hati-hati ya!',
};

const MOOD_DEFAULT_EN: Record<CatMood, string> = {
  happy: 'Purr~ Your cashflow is in surplus! Amazing!',
  cozy: 'Meow~ Ready to log today’s treats?',
  worried: 'Meow?! Spending is running hot, watch your budget!',
};

/** Interactive Kawaii Cat Companion — tap to pet for purrs, customize breed/accessory, and view streak! */
export function KawaiiMoodCat({
  mood,
  lang,
  streak = 0,
}: {
  mood: CatMood;
  lang: Language;
  streak?: number;
}) {
  const [petted, setPetted] = useState(false);
  const [petCount, setPetCount] = useState(0);
  const [bubble, setBubble] = useState<string | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [breed, setBreed] = useState<CatBreed>(() => {
    const saved = localStorage.getItem('meo_breed') as CatBreed | null;
    return saved && saved in BREED_STYLES ? saved : 'calico';
  });
  const [accessory, setAccessory] = useState<CatAccessory>(() => {
    const saved = localStorage.getItem('meo_accessory') as CatAccessory | null;
    return saved && saved in ACCESSORY_LABELS ? saved : 'none';
  });
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  function pickBreed(next: CatBreed) {
    setBreed(next);
    localStorage.setItem('meo_breed', next);
  }

  function pickAccessory(next: CatAccessory) {
    setAccessory(next);
    localStorage.setItem('meo_accessory', next);
  }

  function handlePet() {
    const lines = lang === 'id' ? PET_LINES_ID : PET_LINES_EN;
    const nextIdx = petCount % lines.length;
    setPetCount((c) => c + 1);
    setPetted(true);
    setBubble(lines[nextIdx]);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setPetted(false);
    }, 1800);
  }

  const displayMessage =
    bubble ?? (lang === 'id' ? MOOD_DEFAULT_ID[mood] : MOOD_DEFAULT_EN[mood]);

  const effectiveMood = petted ? 'love' : mood;
  const palette = BREED_STYLES[breed];
  const eyeColor = breed === 'tuxedo' ? '#FFF8EE' : '#4A302B';

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-3.5">
        <button
          type="button"
          onClick={handlePet}
          title={lang === 'id' ? 'Klik untuk elus Meo!' : 'Tap to pet Meo!'}
          className="relative group shrink-0 rounded-[24px] p-1.5 transition-transform duration-200 hover:scale-105 active:scale-95 cursor-pointer"
          style={{
            background: 'var(--bg-surface-solid)',
            border: '2px solid var(--border-hairline)',
            boxShadow: '0 6px 16px rgba(154, 88, 74, 0.10)',
          }}
        >
          {/* Floating hearts when petted */}
          {petted && (
            <div key={petCount} className="pointer-events-none absolute -top-2 right-0 flex gap-1">
              <svg viewBox="0 0 16 16" className="h-4 w-4 text-[#FF6B8B] animate-kawaii-heart" fill="currentColor">
                <path d="M8 14s-5.5-3.4-5.5-7.2C2.5 4.8 4 3.5 5.6 3.5c1 0 1.9.5 2.4 1.3.5-.8 1.4-1.3 2.4-1.3 1.6 0 3.1 1.3 3.1 3.3C13.5 10.6 8 14 8 14Z" />
              </svg>
              <svg
                viewBox="0 0 16 16"
                className="h-3 w-3 text-[#FFA94D] animate-kawaii-heart"
                style={{ animationDelay: '120ms' }}
                fill="currentColor"
              >
                <path d="M8 14s-5.5-3.4-5.5-7.2C2.5 4.8 4 3.5 5.6 3.5c1 0 1.9.5 2.4 1.3.5-.8 1.4-1.3 2.4-1.3 1.6 0 3.1 1.3 3.1 3.3C13.5 10.6 8 14 8 14Z" />
              </svg>
            </div>
          )}

          <svg viewBox="0 0 88 82" className="h-16 w-16 sm:h-[72px] sm:w-[72px] animate-kawaii-float" fill="none" aria-hidden="true">
            {/* Soft sparkle */}
            <path d="M10 17 L12.5 11.5 L15 17 L12.5 22.5 Z" fill="#FFB259" />
            <circle cx="77" cy="14" r="2.6" fill="#FF8DA5" />
            {/* Left ear */}
            <path d="M21 31 L18 11 L36 22 Z" fill={palette.body} stroke="#4A302B" strokeWidth="3" strokeLinejoin="round" />
            <path d="M23 26 L22 16 L32 22.5 Z" fill={palette.earInner} />
            {/* Right ear */}
            <path d="M67 31 L70 11 L52 22 Z" fill={palette.body} stroke="#4A302B" strokeWidth="3" strokeLinejoin="round" />
            <path d="M65 26 L66 16 L56 22.5 Z" fill={palette.earInner} />
            {/* Head + chubby body */}
            <path
              d="M16 68 C15 44, 24 22, 44 22 C64 22, 73 44, 72 68 C72 74, 64 76, 44 76 C24 76, 16 74, 16 68 Z"
              fill={palette.body}
              stroke="#4A302B"
              strokeWidth="3.2"
              strokeLinejoin="round"
            />
            {/* Tuxedo white muzzle / Siam mask */}
            {breed === 'tuxedo' && <ellipse cx="44" cy="53" rx="16" ry="11" fill="#FFFDFB" />}
            {breed === 'siam' && <ellipse cx="44" cy="48" rx="15" ry="10" fill="#8D6E63" opacity="0.28" />}
            {/* Forehead stripes */}
            <path d="M40 23 L40 29 M44 22.5 L44 30 M48 23 L48 29" stroke={palette.stripe} strokeWidth="2.8" strokeLinecap="round" />

            {/* Accessories */}
            {accessory === 'ribbon' && (
              <g>
                <path d="M54 20 L65 15 L63 26 Z" fill="#FF5C8A" stroke="#4A302B" strokeWidth="2" strokeLinejoin="round" />
                <path d="M74 20 L63 15 L65 26 Z" fill="#FF5C8A" stroke="#4A302B" strokeWidth="2" strokeLinejoin="round" />
                <circle cx="64" cy="20.5" r="3" fill="#FFD166" stroke="#4A302B" strokeWidth="1.8" />
              </g>
            )}
            {accessory === 'strawberry' && (
              <g>
                <path d="M36 19 C36 12, 52 12, 52 19 C52 24, 48 26, 44 26 C40 26, 36 24, 36 19 Z" fill="#FF5C7C" stroke="#4A302B" strokeWidth="2.2" />
                <path d="M39 14 L44 10 L49 14" fill="#2DBE8D" stroke="#4A302B" strokeWidth="2" strokeLinejoin="round" />
                <circle cx="41" cy="19" r="1" fill="#FFFDFB" />
                <circle cx="47" cy="19" r="1" fill="#FFFDFB" />
                <circle cx="44" cy="22" r="1" fill="#FFFDFB" />
              </g>
            )}

            {/* Eyes by mood */}
            {effectiveMood === 'love' && (
              <>
                <path d="M29 45 Q33 39 37 45" stroke={eyeColor} strokeWidth="3" strokeLinecap="round" />
                <path d="M51 45 Q55 39 59 45" stroke={eyeColor} strokeWidth="3" strokeLinecap="round" />
              </>
            )}
            {effectiveMood === 'happy' && (
              <>
                <circle cx="33" cy="44" r="3.4" fill={eyeColor} />
                <circle cx="55" cy="44" r="3.4" fill={eyeColor} />
                <circle cx="31.8" cy="42.6" r="1.2" fill="#FFFFFF" />
                <circle cx="53.8" cy="42.6" r="1.2" fill="#FFFFFF" />
              </>
            )}
            {effectiveMood === 'cozy' && (
              <>
                <circle cx="33" cy="45" r="3.1" fill={eyeColor} />
                <circle cx="55" cy="45" r="3.1" fill={eyeColor} />
                <circle cx="32" cy="43.8" r="1.1" fill="#FFFFFF" />
                <circle cx="54" cy="43.8" r="1.1" fill="#FFFFFF" />
              </>
            )}
            {effectiveMood === 'worried' && (
              <>
                <circle cx="33" cy="45" r="3.1" fill={eyeColor} />
                <circle cx="55" cy="45" r="3.1" fill={eyeColor} />
                <path d="M28 39 L36 37" stroke={eyeColor} strokeWidth="2.2" strokeLinecap="round" />
                <path d="M60 39 L52 37" stroke={eyeColor} strokeWidth="2.2" strokeLinecap="round" />
                <path d="M68 35 C68 35, 72 40, 72 42.5 A4 4 0 0 1 64 42.5 C64 40, 68 35, 68 35 Z" fill="#8CD4FF" stroke="#4A302B" strokeWidth="1.8" />
              </>
            )}

            {/* Glasses accessory */}
            {accessory === 'glasses' && (
              <g stroke="#4A302B" strokeWidth="2.2" fill="rgba(255,255,255,0.22)">
                <circle cx="33" cy="44.5" r="7" />
                <circle cx="55" cy="44.5" r="7" />
                <path d="M40 44.5 L48 44.5" />
              </g>
            )}

            {/* Rosy cheeks */}
            <ellipse cx="26" cy="50" rx="5" ry="3" fill="#FF9EB6" opacity="0.85" />
            <ellipse cx="62" cy="50" rx="5" ry="3" fill="#FF9EB6" opacity="0.85" />

            {/* Mouth */}
            {effectiveMood === 'worried' ? (
              <path d="M40 52 Q44 48 48 52" stroke="#4A302B" strokeWidth="2.4" strokeLinecap="round" />
            ) : (
              <path d="M39 50 Q41.5 53.5 44 50 Q46.5 53.5 49 50" stroke="#4A302B" strokeWidth="2.4" strokeLinecap="round" />
            )}

            {/* Collar & gold coin charm */}
            <path d="M28 62 Q44 67 60 62" stroke="#FF6B8B" strokeWidth="3.5" strokeLinecap="round" />
            <circle cx="44" cy="66" r="4.5" fill="#FFD166" stroke="#4A302B" strokeWidth="2.2" />
            <path d="M44 63.5 L44 68.5" stroke="#9C6515" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>

        {/* Cute Speech Bubble + Streak & Customize pill */}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div
            className="relative rounded-2xl px-3.5 py-2.5 text-xs font-extrabold leading-relaxed"
            style={{
              background: 'var(--bg-surface-solid)',
              border: '2px solid var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <span key={displayMessage} className="block animate-kawaii-pop">
              {displayMessage}
            </span>
            <div className="flex flex-wrap items-center justify-between gap-2 mt-1.5">
              <span className="text-[10px] font-bold" style={{ color: 'var(--text-muted)' }}>
                {lang === 'id' ? 'Ketuk Meo untuk elus~' : 'Tap Meo to pet~'}
              </span>
              <div className="flex items-center gap-1.5">
                {streak > 0 && (
                  <span
                    className="rounded-full px-2 py-0.5 text-[10px] font-extrabold font-mono-num"
                    style={{ backgroundColor: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}
                  >
                    {streak} {lang === 'id' ? 'hari streak' : 'day streak'}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setCustomOpen((v) => !v)}
                  className="rounded-full px-2 py-0.5 text-[10px] font-extrabold cursor-pointer transition-colors"
                  style={{ backgroundColor: 'var(--accent-red-soft)', color: 'var(--accent-primary)' }}
                >
                  {customOpen ? (lang === 'id' ? 'Tutup' : 'Close') : lang === 'id' ? 'Ganti Meo' : 'Customize'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Inline Cute Breed & Accessory Picker */}
      {customOpen && (
        <div
          className="animate-kawaii-pop rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3 text-[11px]"
          style={{
            background: 'var(--bg-surface-solid)',
            border: '2px solid var(--border-hairline)',
          }}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-extrabold mr-1" style={{ color: 'var(--text-muted)' }}>
              {lang === 'id' ? 'Ras:' : 'Breed:'}
            </span>
            {(Object.keys(BREED_STYLES) as CatBreed[]).map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => pickBreed(b)}
                className="rounded-full px-2.5 py-1 font-extrabold cursor-pointer transition-all"
                style={{
                  background: breed === b ? 'var(--accent-primary)' : 'var(--bg-subtle)',
                  color: breed === b ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                {BREED_STYLES[b].label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-extrabold mr-1" style={{ color: 'var(--text-muted)' }}>
              {lang === 'id' ? 'Aksesoris:' : 'Style:'}
            </span>
            {(Object.keys(ACCESSORY_LABELS) as CatAccessory[]).map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => pickAccessory(a)}
                className="rounded-full px-2.5 py-1 font-extrabold cursor-pointer transition-all"
                style={{
                  background: accessory === a ? 'var(--accent-aqua)' : 'var(--bg-subtle)',
                  color: accessory === a ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                {ACCESSORY_LABELS[a]}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Cute Empty State Cat peeking from a cozy pastel box */
export function KawaiiCatEmptyState({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="py-7 px-4 flex flex-col items-center justify-center text-center gap-2.5">
      <svg viewBox="0 0 110 82" className="h-20 w-24 animate-kawaii-float" fill="none" aria-hidden="true">
        {/* Cat ears & head peeking */}
        <path d="M35 32 L32 16 L46 25 Z" fill="#FFFDFB" stroke="#4A302B" strokeWidth="2.8" strokeLinejoin="round" />
        <path d="M36 28 L35 20 L42 25 Z" fill="#FFA6BC" />
        <path d="M75 32 L78 16 L64 25 Z" fill="#FFFDFB" stroke="#4A302B" strokeWidth="2.8" strokeLinejoin="round" />
        <path d="M74 28 L75 20 L68 25 Z" fill="#FFA6BC" />
        <path
          d="M32 48 C32 29, 41 22, 55 22 C69 22, 78 29, 78 48 Z"
          fill="#FFFDFB"
          stroke="#4A302B"
          strokeWidth="2.8"
        />
        <circle cx="46" cy="36" r="2.6" fill="#4A302B" />
        <circle cx="64" cy="36" r="2.6" fill="#4A302B" />
        <ellipse cx="40" cy="40" rx="3.8" ry="2.2" fill="#FF9EB6" opacity="0.85" />
        <ellipse cx="70" cy="40" rx="3.8" ry="2.2" fill="#FF9EB6" opacity="0.85" />
        <path d="M51 39 Q53 41.5 55 39 Q57 41.5 59 39" stroke="#4A302B" strokeWidth="2.1" strokeLinecap="round" />
        {/* Cozy cardboard box */}
        <rect x="20" y="45" width="70" height="30" rx="8" fill="#F8D2A4" stroke="#4A302B" strokeWidth="2.8" />
        <path d="M20 53 L90 53" stroke="#E5B278" strokeWidth="2.5" />
        {/* Little paws holding box edge */}
        <ellipse cx="40" cy="46" rx="5.5" ry="3.8" fill="#FFFDFB" stroke="#4A302B" strokeWidth="2.5" />
        <ellipse cx="70" cy="46" rx="5.5" ry="3.8" fill="#FFFDFB" stroke="#4A302B" strokeWidth="2.5" />
        {/* Paw print sticker on box */}
        <circle cx="55" cy="64" r="3" fill="#4A302B" opacity="0.28" />
        <circle cx="50" cy="59.5" r="1.4" fill="#4A302B" opacity="0.28" />
        <circle cx="55" cy="58" r="1.4" fill="#4A302B" opacity="0.28" />
        <circle cx="60" cy="59.5" r="1.4" fill="#4A302B" opacity="0.28" />
      </svg>
      <div className="space-y-1 max-w-xs">
        <div className="text-sm font-extrabold font-kawaii">{title}</div>
        {subtitle && (
          <p className="text-xs font-semibold leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
}

/** Kawaii Candy-Pastel Palette for Charts & Category Pills */
const PASTEL_PALETTE = [
  '#FF6B8B', // strawberry sakura
  '#2DBE8D', // matcha mint
  '#FFA94D', // honey peach
  '#A67CFF', // taro lavender
  '#5BB5FF', // sky milk
  '#F5B942', // butter pudding
  '#F472B6', // cotton candy
];

export const PASTEL_ROW_BG = [
  { bg: '#FFF0F4', badge: '#FFD9E3', accent: '#E8486F' }, // strawberry
  { bg: '#EBFBF4', badge: '#CCF3E2', accent: '#1EA87C' }, // matcha
  { bg: '#FFF5E8', badge: '#FFE2BF', accent: '#D97B16' }, // honey peach
  { bg: '#F5F0FF', badge: '#E6DAFF', accent: '#8B5CF6' }, // taro
  { bg: '#EDF7FF', badge: '#D4ECFF', accent: '#2E8CE6' }, // sky milk
  { bg: '#FFFBE8', badge: '#FFF0B8', accent: '#C68A0A' }, // butter
];

export function getPastelRowStyle(seed: number, isDark: boolean) {
  const item = PASTEL_ROW_BG[Math.abs(seed) % PASTEL_ROW_BG.length];
  if (isDark) {
    return {
      bg: 'rgba(255, 224, 232, 0.065)',
      badge: `${item.accent}2B`,
      accent: item.accent,
    };
  }
  return item;
}

/** Cute Kawaii Pastel Donut Chart with hover focus */
export function PastelDonutChart({
  items,
  total,
  currency,
  lang,
}: {
  items: CategoryBreakdownItem[];
  total: number;
  currency: Currency;
  lang: Language;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const size = 160;
  const stroke = 26;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  const topItems = items.slice(0, 6);
  const activeItem = activeIdx !== null ? topItems[activeIdx] : null;
  let cumulative = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--bg-subtle)"
            strokeWidth={stroke}
          />
          {total > 0 &&
            topItems.map((item, idx) => {
              const frac = item.total / total;
              const dash = Math.max(0, frac * circumference);
              const offset = -cumulative * circumference;
              cumulative += frac;
              const color = PASTEL_PALETTE[idx % PASTEL_PALETTE.length];
              const isHovered = activeIdx === idx;
              return (
                <circle
                  key={item.categoryId}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={color}
                  strokeWidth={isHovered ? stroke + 4 : stroke}
                  strokeDasharray={`${dash} ${circumference}`}
                  strokeDashoffset={offset}
                  strokeLinecap="butt"
                  opacity={activeIdx === null || isHovered ? 1 : 0.45}
                  className="transition-all duration-200 cursor-pointer"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onMouseLeave={() => setActiveIdx(null)}
                />
              );
            })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-3">
          <span
            className="text-[10px] font-extrabold uppercase tracking-wide truncate max-w-[92px]"
            style={{ color: 'var(--text-muted)' }}
          >
            {activeItem ? activeItem.categoryName : lang === 'id' ? 'Total' : 'Total'}
          </span>
          <span className="text-xs font-extrabold font-mono-num leading-tight mt-0.5">
            {formatMoney(activeItem ? activeItem.total : total, currency, lang)}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2">
        {topItems.length === 0 ? (
          <div className="text-xs font-semibold text-center py-4" style={{ color: 'var(--text-muted)' }}>
            {lang === 'id' ? 'Belum ada pengeluaran di periode ini~' : 'No expenses in this period yet~'}
          </div>
        ) : (
          topItems.map((item, idx) => (
            <div
              key={item.categoryId}
              onMouseEnter={() => setActiveIdx(idx)}
              onMouseLeave={() => setActiveIdx(null)}
              className="flex items-center justify-between gap-2 text-xs rounded-xl px-2.5 py-1.5 transition-colors cursor-pointer"
              style={{
                background: activeIdx === idx ? 'var(--bg-subtle)' : 'transparent',
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-3 w-3 rounded-full shrink-0 border border-white/70"
                  style={{ backgroundColor: PASTEL_PALETTE[idx % PASTEL_PALETTE.length] }}
                />
                <span className="font-extrabold truncate">{item.categoryName}</span>
              </div>
              <span className="font-mono-num font-extrabold shrink-0" style={{ color: 'var(--text-secondary)' }}>
                {item.sharePercent}%
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
