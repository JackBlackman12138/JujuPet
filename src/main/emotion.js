// 表情映射：优先用模型给的 [emo:xxx]；标签缺失或不认识时，按回复内容关键词粗映射
// 返回的是情绪键（happy / cry / …），由 manifest.emotions 再映射到动画状态

const SYNONYMS = {
  joy: 'happy', joyful: 'happy', excited: 'happy', cheerful: 'happy', glad: 'happy', laugh: 'happy', laughing: 'happy', fun: 'happy',
  embarrassed: 'shy', blush: 'shy', bashful: 'shy',
  mad: 'angry', annoyed: 'angry', grumpy: 'angry', tsundere: 'angry',
  upset: 'sad', sorry: 'sad', lonely: 'sad', down: 'sad',
  crying: 'cry', sob: 'cry', sobbing: 'cry', tears: 'cry',
  surprised: 'surprise', amazed: 'surprise', wow: 'surprise',
  shocked: 'shock', stunned: 'shock', scared: 'shock',
  sleepy: 'tired', exhausted: 'tired', dazed: 'tired',
  thinking: 'think', curious: 'think', confused: 'think', pondering: 'think',
  neutral: 'normal', calm: 'normal', talk: 'normal',
  affection: 'love', loving: 'love', touched: 'love', grateful: 'love',
  playful: 'tease', teasing: 'tease', cheeky: 'tease',
  starving: 'hungry', food: 'hungry',
  unimpressed: 'speechless', meh: 'speechless', bored: 'speechless',
  encourage: 'proud', cheer: 'proud', determined: 'proud', confident: 'smug'
};

// 顺序即优先级：越“强烈”的情绪越靠前
const KEYWORDS = [
  ['cry', /(呜呜|哭了|想哭|泪|QAQ|T_T|TAT|😭|😢|\bsob\b|crying)/i],
  ['shock', /(震惊|什么[？?]{1,}[!！]|天哪|天啊|不会吧|啊[？?]+[!！]|😱|\bwhat\?!|\bomg\b)/i],
  ['angry', /(生气|气死|哼[！!]|讨厌啦|不理你|😠|😤|\bannoyed\b|\bmad\b)/i],
  ['love', /(喜欢你|爱你|最喜欢|抱抱|贴贴|❤|♥|💕|\blove you\b|\bhug\b)/i],
  ['shy', /(害羞|脸红|不好意思|羞羞|才、才|😳|\bblush)/i],
  ['hungry', /(好饿|饿了|好吃|美食|零食|馋|吃饭|🍜|🍰|\bhungry\b|\byummy\b|\bdelicious\b)/i],
  ['tired', /(好累|困了|好困|熬夜|没力气|累死|😴|\bsleepy\b|\btired\b)/i],
  ['tease', /(略略略|才不|哼哼|😜|😝|\bnyeh\b|\bbleh\b)/i],
  ['smug', /(嘿嘿嘿|得意|厉害吧|本小姐|不愧是我|😏|\bof course i\b)/i],
  ['sad', /(难过|伤心|可惜|遗憾|好遗憾|😞|😔|\bsad\b|\bsorry\b)/i],
  ['speechless', /(无语|服了|……$|。。。|😑|🙄|\bugh\b)/i],
  ['surprise', /(哇[!！]?|真的吗|居然|竟然|没想到|😮|\bwow\b|\breally\?)/i],
  ['proud', /(加油|你可以的|冲鸭|干得漂亮|好棒|💪|\byou can do it\b|\bgreat job\b)/i],
  ['think', /(让我想想|嗯……|唔……|思考|🤔|\blet me think\b|\bhmm\b)/i],
  ['happy', /(哈哈|嘻嘻|嘿嘿|开心|太好了|耶[!！]?|好呀|😊|😄|🎉|\byay\b|\bhaha\b)/i]
];

const TAG_RE = /\[emo:\s*([a-z_]+)\s*\]/i;

function normalize(tag, known) {
  if (!tag) return null;
  const t = tag.toLowerCase();
  if (known.includes(t)) return t;
  const s = SYNONYMS[t];
  return s && known.includes(s) ? s : null;
}

function classify(text) {
  const t = String(text || '');
  for (const [emo, re] of KEYWORDS) if (re.test(t)) return emo;
  return 'normal';
}

// text：模型完整回复（可含标签）；known：manifest.emotions 的键
function resolve(text, known) {
  const m = String(text || '').match(TAG_RE);
  const fromTag = m ? normalize(m[1], known) : null;
  if (fromTag) return { emotion: fromTag, source: 'tag' };
  const clean = String(text || '').replace(/\[(emo|remind):[^\]]*\]/gi, '');
  const guess = classify(clean);
  return { emotion: known.includes(guess) ? guess : 'normal', source: 'keyword' };
}

module.exports = { resolve, classify, normalize, SYNONYMS, KEYWORDS, TAG_RE };
