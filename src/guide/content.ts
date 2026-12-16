/**
 * 新手說明的唯一文案來源：頁面（GuidePage）、分享預覽（vite.config 的 guide-static-pages）
 * 和 sitemap 檢查（scripts/test-guide.mjs）都讀這份。
 *
 * 規則：
 * - 按鈕名稱要和各站畫面上的字一樣，改按鈕時要一起改這裡。
 * - 活動日期、獎項、機率不寫在這裡，只連到扭蛋活動頁，避免兩邊不一致。
 */
export interface GuideLink {
  label: string;
  href: string;
}

export interface GuideStep {
  title: string;
  text: string;
  link?: GuideLink;
  /** 遊戲版：Kiwimu 先說的話，以及客人點了畫面之後的回應 */
  say: string;
  reply: string;
}

export interface Guide {
  slug: string;
  /** 首頁列表用：客人想做的事 */
  intent: string;
  summary: string;
  /** 遊戲版開場與過關的對話 */
  hello: string;
  bye: string;
  title: string;
  lead: string;
  steps: GuideStep[];
  /** 介紹用的清單，沒有先後順序，不顯示編號 */
  unordered?: boolean;
  notes: string[];
  action: GuideLink;
  more?: GuideLink[];
}

const from = (url: string) => `${url}?from=passport_guide`;

export const STORE_GACHA_URL = from('https://gacha.kiwimu.com/store');
export const LINE_URL = 'https://lin.ee/MndRHE2';

export const GUIDE_INDEX = {
  title: '今天想在月島做什麼？',
  description: '第一次來月島甜點？做測驗、預訂甜點、到店扭蛋、查訂單，每件事用幾個步驟說明，不用登入就能看。',
};

export const GUIDES: Guide[] = [
  {
    slug: 'start',
    intent: '第一次認識月島',
    summary: '月島是什麼，五個網站各做什麼',
    hello: '嗨，我是 Kiwimu。跟我走一圈，認識月島的五個地方。',
    bye: '走完一圈了。之後想去哪裡，都找得到路。',
    title: '第一次認識月島',
    lead: '月島是台南安南區的甜點店，Kiwimu 是住在月島的白色小鳥。五個網站各做一件事，挑你需要的用就好。',
    unordered: true,
    steps: [
      { title: 'MBTI：認識自己', say: '第一站是 MBTI。點亮起來的地方看看。', reply: '40 個生活情境，看看你最近的習慣。', text: '回答 40 個生活情境，看看你最近習慣怎麼回應。', link: { label: '打開 MBTI', href: from('https://kiwimu.com/') } },
      { title: '島嶼地圖：找到我們', say: '再來是島嶼地圖。', reply: '店址、營業時間和甜點菜單都在這裡。', text: '看店址、營業時間和甜點菜單，也可以在這裡預訂到店取貨。', link: { label: '打開島嶼地圖', href: from('https://map.kiwimu.com/') } },
      { title: '甜點預訂：帶一份回家', say: '聞到甜味了嗎？', reply: '選口味和取貨日期，就能帶一份回家。', text: '選口味、尺寸和取貨日期，送出後由店家確認。', link: { label: '看甜點菜單', href: from('https://map.kiwimu.com/menu') } },
      { title: '遊戲中心：玩扭蛋', say: '前面有台扭蛋機。', reply: '線上有小遊戲，活動開放時，來店也能抽扭蛋。', text: '線上有小遊戲。店內的「月島每日一抽」，活動開放時來店就能玩。', link: { label: '打開遊戲中心', href: from('https://gacha.kiwimu.com/') } },
      { title: '會員護照：找紀錄', say: '最後一站，你的護照。', reply: '登入後，訂單、報告和集章都在這裡。', text: '用 Google 登入，查看訂單、測驗報告和集章。', link: { label: '打開會員護照', href: '/?tab=hub' } },
    ],
    notes: ['看菜單、做測驗和下單都不需要先登入。', '想把紀錄留在同一個帳號，再登入會員護照。'],
    action: { label: '先看甜點菜單', href: from('https://map.kiwimu.com/menu') },
  },
  {
    slug: 'quiz',
    intent: '做人格測驗',
    summary: '40 題，不用登入就能開始',
    hello: '測驗沒有標準答案。先陪我試一題，就知道怎麼玩。',
    bye: '你已經會了。正式的 40 題，慢慢選就好。',
    title: '怎麼做人格測驗',
    lead: '測驗沒有標準答案。兩個選項都像你的時候，選最近比較常出現的反應。',
    steps: [
      { title: '打開測驗', say: '按下「開始測驗」，不用先註冊。', reply: '出發！', text: '進入 Kiwimu MBTI 開始作答，不用先註冊。' },
      { title: '回答 40 題', say: '選一個比較像你的答案。', reply: '選好就會到下一題。想改答案，按「上一題」。', text: '點一個答案就會到下一題。想修改，按「上一題」。' },
      { title: '中途可以休息', say: '累了嗎？按「暫停作答」。', reply: '進度留在這個瀏覽器，用同一台裝置回來繼續。', text: '按「暫停作答」。進度會留在同一台裝置的同一個瀏覽器。' },
      { title: '看結果', say: '答完了，翻開結果卡。', reply: '這是示範的類型。你的結果和第一章可以免費看。', text: '答完會看到你的類型，以及免費試讀的第一章。' },
      { title: '把報告留下來', say: '取得完整報告時登入，就能收進書架。', reply: '收好了。之後從「我的報告」再打開。', text: '取得完整報告時登入，之後可以從「我的報告」再打開。' },
    ],
    notes: ['完整報告的價格與優惠，以報告頁當下顯示的為準。', '測驗用來認識自己的習慣，不是心理診斷。'],
    action: { label: '開始測驗', href: from('https://kiwimu.com/read/quiz') },
    more: [{ label: '我的報告', href: from('https://kiwimu.com/read/library') }],
  },
  {
    slug: 'order',
    intent: '預訂甜點',
    summary: '從選口味到取貨',
    hello: '想帶甜點回家嗎？我們先練習訂一次，不會真的送出。',
    bye: '練習完成。換你選自己想吃的口味。',
    title: '怎麼預訂甜點',
    lead: '到店取貨，從甜點菜單預訂最簡單。下面是菜單預訂的步驟。',
    steps: [
      { title: '選甜點', say: '想吃哪一個？點一個加入購物車。', reply: '放進購物車了。正式菜單還有更多口味。', text: '打開甜點菜單，選口味和尺寸，加入購物車。飲品只供店內飲用，不開放預訂。' },
      { title: '填取貨資料', say: '挑一個取貨日。灰色的不能選。', reply: '最快是三天後。再填姓名和手機就好。', text: '填姓名、手機和取貨日期。最快可以選三天後，灰色日期是滿單或公休。' },
      { title: '傳送到 LINE', say: '訂單訊息會帶到 LINE。記得按傳送。', reply: '送出了。沒按傳送，我們就看不到訊息。', text: '按「確認並傳送至 LINE」，到月島的 LINE 對話按下送出。沒有自動帶入文字時，把訂單訊息複製貼上。' },
      { title: '等店家確認', say: '店家正在看訂單。點一下看回覆。', reply: '訂單和付款方式，都在 LINE 跟你確認。', text: '我們會在 LINE 跟你確認訂單內容和付款方式。' },
      { title: '到店取貨', say: '取貨日到了，敲敲門。', reply: '說出訂購人姓名，就能帶甜點回家。', text: '在約定的日期來店，告訴店員訂購人姓名。' },
    ],
    notes: [
      '想在網站直接完成訂單，或查看能不能宅配，可以改用 SHOP 線上預訂。能否宅配依商品而定。',
      '登入後再下單，訂單會出現在會員護照。沒登入也能下單，要查詢時請用 LINE 聯絡我們。',
      '對食材過敏，請在下單前先問店家。',
    ],
    action: { label: '看甜點菜單', href: from('https://map.kiwimu.com/menu') },
    more: [
      { label: 'SHOP 線上預訂', href: from('https://shop.kiwimu.com/') },
      { label: '訂購常見問題', href: from('https://shop.kiwimu.com/faq') },
    ],
  },
  {
    slug: 'gacha',
    intent: '到店玩扭蛋',
    summary: '怎麼抽、怎麼領獎',
    hello: '那台金色扭蛋機是我顧的。先教你怎麼抽、怎麼領獎。',
    bye: '活動開放時，到店跟店員說「我要扭蛋」就好。',
    title: '怎麼玩來店扭蛋',
    lead: '活動期間，當天在店內消費或取貨，每人每天可以抽一次，不限金額，也不用登入會員。',
    steps: [
      { title: '消費或取貨', say: '當天消費或取貨後，跟店員說一句話。', reply: '不限金額，每人每天一次。', text: '跟店員說「我要扭蛋」。' },
      { title: '掃店內的 QR code', say: '用手機掃店裡的 QR code。', reply: '第一次要填姓名、手機和生日。下次只要手機。', text: '打開活動頁。第一次參加要填姓名、手機和生日，之後只要輸入手機。' },
      { title: '輸入今日驗證碼', say: '店員會告訴你今天的驗證碼。輸入看看。', reply: '通過了。驗證碼每天都不一樣。', text: '跟店員拿當天的驗證碼，在自己的手機輸入。' },
      { title: '轉扭蛋', say: '來，轉動金色旋鈕。', reply: '掉出來了！', text: '點金色旋鈕，當場知道結果。' },
      { title: '領獎', say: '這是示範兌換券。把連結複製起來。', reply: '存好，不要轉傳。現場領的獎品，直接請店員核銷。', text: '現場獎品請店員核銷。下次來店才用的獎品，請按「複製兌換連結」，存到私人記事本。' },
    ],
    notes: [
      '活動是否開放、日期、獎項和機率，以扭蛋活動頁公布的為準。',
      '宅配訂單不能參加。',
      '兌換連結不要轉傳。遺失時，告訴店員姓名、手機和生日，核對後可以補發。',
      '未滿 18 歲，請先取得法定代理人同意再填資料。',
    ],
    action: { label: '打開扭蛋活動頁', href: STORE_GACHA_URL },
    more: [{ label: '完整玩法與須知', href: from('https://gacha.kiwimu.com/store/rules') }],
  },
  {
    slug: 'member',
    intent: '查訂單、報告和集章',
    summary: '登入會員護照',
    hello: '你的訂單、報告和集章，都收在同一本護照裡。',
    bye: '記得每次用同一個 Google 帳號，紀錄才會在一起。',
    title: '怎麼用會員護照',
    lead: '會員護照把訂單、測驗報告和集章放在一起。第一次用 Google 登入，就會建立會員。',
    steps: [
      { title: '登入', say: '點 Google 登入，選常用的帳號。', reply: '第一次登入，就會建立會員。', text: '在會員首頁按「使用 Google 登入」，選一個常用的帳號。' },
      { title: '查訂單', say: '打開「我的訂單」看看。', reply: '狀態、取貨時間和金額都在這裡。', text: '打開「我的訂單」，看最近一筆訂單的狀態、取貨時間和金額。' },
      { title: '看報告', say: '書架上有你的 MBTI 報告。', reply: '隨時可以回來重讀。', text: '在「我的報告」按「開啟報告清單」，重讀存在帳號裡的 MBTI 報告。' },
      { title: '集章', say: '到店後，在「我的集章」領印章。', reply: '到店集章需要允許手機定位。', text: '切到「我的集章」，裡面有線上和到店的任務。到店集章需要允許手機定位。' },
    ],
    notes: [
      '訂單沒出現，先確認登入的是下單時的同一個 Google 帳號。沒登入時下的訂單，請用 LINE 聯絡我們查詢。',
      '積分和探索印章目前留在你使用的裝置，實體兌換還沒開放。',
      '付款和取貨，以店家通知為準。',
    ],
    action: { label: '打開會員護照', href: '/?tab=hub' },
  },
  {
    slug: 'privacy',
    intent: '管理我的資料',
    summary: '跨站紀錄要你同意才會開啟',
    hello: '紀錄要不要放在一起，由你決定。我帶你找開關。',
    bye: '開或關都可以，之後隨時能改。',
    title: '怎麼管理我的資料',
    lead: '「我的跨站紀錄」要你同意才會開啟，也可以隨時關掉。不開啟，一樣能下單、做測驗和抽扭蛋。',
    steps: [
      { title: '找到設定', say: '登入後，在會員首頁打開「帳號設定與探索紀錄」。', reply: '「我的跨站紀錄」就在裡面。', text: '登入會員護照，打開「帳號設定與探索紀錄」，找到「我的跨站紀錄」，按「查看設定」。' },
      { title: '決定要不要開', say: '現在是關著的。想看紀錄，再按同意。', reply: '這個帳號的登入、測驗和下單紀錄，會排在一起。', text: '按「同意整合並查看」，就能看到這個帳號的登入、測驗、下單和打卡紀錄。' },
      { title: '連結來店扭蛋（可不做）', say: '想連結扭蛋紀錄，到店時產生配對碼。', reply: '5 分鐘內請店員核對。不連結也能抽扭蛋。', text: '填扭蛋資料時同意過行銷與跨站整合，才能連結。到店按「產生 5 分鐘配對碼」，請店員核對。' },
      { title: '隨時關閉', say: '改變主意了？關掉就好。', reply: '關好了。原本的訂單和兌獎紀錄還在。', text: '按「關閉整合並解除來店連結」。原本的訂單和兌獎紀錄仍會保留。' },
    ],
    notes: [
      '想查詢、更正或刪除個人資料，請用 LINE 或電話 06-247-5468 聯絡我們。',
    ],
    action: { label: '打開會員護照', href: '/?tab=hub' },
    more: [{ label: '隱私權政策', href: 'https://kiwimu.com/privacy.html' }],
  },
];

export const FAQS: Array<{ q: string; a: string; slug?: string }> = [
  { q: '一定要登入才能用嗎？', a: '不用。看菜單、下單、做測驗和抽扭蛋都不需要會員護照。登入是為了之後找得到紀錄。', slug: 'member' },
  { q: '我的訂單為什麼沒出現？', a: '先確認是不是用下單時的同一個 Google 帳號登入。沒登入時下的訂單不會自動出現，請用 LINE 告訴我們訂購人姓名和取貨日期。', slug: 'member' },
  { q: '扭蛋的兌換連結不見了怎麼辦？', a: '來店告訴店員姓名、手機和生日，核對後可以補發。', slug: 'gacha' },
  { q: '積分可以換東西嗎？', a: '實體兌換還沒開放。開放時會在會員護照說明。', slug: 'member' },
];

export const findGuide = (slug?: string) => GUIDES.find((guide) => guide.slug === slug);
