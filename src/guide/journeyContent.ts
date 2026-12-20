/**
 * 「登島」主線的文案。站在客人的角度排：
 *   這裡跟我有什麼關係 → 我該吃什麼 → 為什麼要去店裡 → 下次還要回來嗎
 * 每一站都拿到一樣東西，最後合成一張登島證。怎麼操作各站，留給 content.ts 的說明。
 *
 * 好處只寫現在真的有的。活動日期、獎項與機率以扭蛋活動頁為準，這裡不寫。
 */
export interface Mood {
  id: string;
  label: string;
  image: string;
  meet: string;
  taste: string;
  tasteImage: string;
  why: string;
  blessing: string;
}

const art = (name: string) => `/assets/guide/${name}.webp`;

/** 甜點名稱要和菜單上的品項一致；照片是月島實拍。 */
export const MOODS: Mood[] = [
  { id: 'out', label: '想出去走走', image: art('island/scene-ENFP-A'), meet: '腳比腦袋先出發的一天。', taste: '北海道經典巴斯克乳酪', tasteImage: art('island/basque'), why: '外層焦香，裡面是濃濃的乳酪。', blessing: '繞遠路，也算抵達。' },
  { id: 'quiet', label: '想安靜一下', image: art('island/scene-INFP-A'), meet: '話少一點，剛剛好的一天。', taste: '特濃宇治抹茶千層', tasteImage: art('island/matcha'), why: '一層一層，適合慢慢吃。', blessing: '今天不用急著回答。' },
  { id: 'tired', label: '有點累了', image: art('island/scene-ISFP-T'), meet: '走慢一點也沒關係的一天。', taste: '經典烤布丁', tasteImage: art('island/pudding'), why: '焦糖先微苦，後面都是甜的。', blessing: '先坐下來，其他的等等再說。' },
  { id: 'party', label: '想慶祝', image: art('island/scene-ESFP-A'), meet: '好消息藏不住的一天。', taste: '北海道十勝戚風蛋糕', tasteImage: art('island/chiffon'), why: '鮮奶油配水果，點上蠟燭就能開始。', blessing: '好事值得切成很多塊。' },
];

/** say：還沒動手前；reply：拿到東西之後；real：離開故事，這件事在月島真的可以做什麼。 */
export const STOPS = [
  { name: '心情', title: '我是 Kiwimu，歡迎', say: '這裡不只有蛋糕。先說說，今天的你像哪一隻？', next: '帶它上島', real: '想更認識自己，有 40 題的免費測驗。' },
  { name: '甜點', title: '廚房', say: '我請廚房照你的心情，準備了一味。打開看看。', next: '收下這一味', real: '想吃的話，可以線上預訂、到店拿。' },
  { name: '祝福', title: '扭蛋機', say: '這台機器裝的是今天的運氣。轉一下旋鈕。', next: '收下祝福', real: '線上每天免費轉一次，活動時來店還能抽甜點。' },
  { name: '印章', title: '登島處', say: '這張登島證是你的。最後一步，自己蓋章。', next: '看我的登島證', real: '來到店裡，會員護照裡還有到店印章可以收。' },
] as const;

export const ENDING = {
  title: '登島完成',
  line: '蛋糕會吃完，你來過的日子會留在島上。下次換個心情，再來一趟。',
};

/** 用客人想要的東西分，不用網站名稱分。 */
export const WISHES = [
  { want: '想更認識自己', get: '40 題免費測驗，看你是哪一型', image: art('mood-quiet'), href: 'https://kiwimu.com/read/quiz?from=passport_guide' },
  { want: '想吃點甜的', get: '從菜單挑一款，選好日期到店拿', image: art('taste-basque'), href: 'https://map.kiwimu.com/menu?from=passport_guide' },
  { want: '想要一點好運', get: '線上每天免費轉一次，收一句祝福', image: art('capsule'), href: 'https://gacha.kiwimu.com/?from=passport_guide' },
  { want: '想把紀錄留著', get: '訂單、報告、集章放在一起', image: art('face'), href: '/?tab=hub' },
];

export const findMood = (id?: string | null) => MOODS.find((mood) => mood.id === id);

const KEY = 'kiwimu_island_pass';
export interface Pass { mood: string; date: string }

/** 登島證只存在這台裝置，不送到後端，也不是集章或兌換憑證。 */
export function readPass(): Pass | null {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Pass> | null;
    return value && findMood(value.mood) && typeof value.date === 'string' ? { mood: value.mood!, date: value.date } : null;
  } catch {
    return null;
  }
}

export function savePass(mood: string): Pass {
  const pass = { mood, date: new Date().toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: 'numeric', day: 'numeric' }) };
  try {
    localStorage.setItem(KEY, JSON.stringify(pass));
  } catch {
    // 存不了就只在這次顯示。
  }
  return pass;
}

// 「上一步」回到的幕。第一幕（orbit）沒有上一步；順序與 useJourney 的 stops 一致。
export const SCENE_BEFORE: Record<string, string> = {
  water: 'orbit', hello: 'water', trail: 'hello', mood: 'trail',
  dessert: 'mood', photo: 'dessert', machine: 'photo', blessing: 'machine',
  paper: 'blessing', stamped: 'paper', end: 'stamped',
};
