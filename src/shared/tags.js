// 情绪标签：主进程（emotion.js）和桌宠窗口（pet.js）共用
// 模型可能写成 [emo:happy]、[happy]、[emo：开心]、[开心]，统一识别；
// 气泡里把标签换成对应的 emoji，记忆里则整个去掉（免得模型学会错误格式）
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m;
  else root.JujuTags = m;
})(typeof self !== 'undefined' ? self : this, function () {
  const SYNONYMS = {
    joy: 'happy', joyful: 'happy', excited: 'happy', cheerful: 'happy', glad: 'happy', laugh: 'happy', laughing: 'happy', fun: 'happy', smile: 'happy',
    embarrassed: 'shy', blush: 'shy', bashful: 'shy',
    mad: 'angry', annoyed: 'angry', grumpy: 'angry', tsundere: 'angry', pout: 'angry',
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
    encourage: 'proud', cheer: 'proud', determined: 'proud', confident: 'smug',
    // 中文标签
    开心: 'happy', 高兴: 'happy', 快乐: 'happy', 兴奋: 'happy', 笑: 'happy',
    害羞: 'shy', 脸红: 'shy', 生气: 'angry', 傲娇: 'angry', 哼: 'angry',
    难过: 'sad', 伤心: 'sad', 委屈: 'sad', 惊讶: 'surprise', 吃惊: 'surprise',
    思考: 'think', 疑惑: 'think', 平静: 'normal', 普通: 'normal',
    喜欢: 'love', 爱心: 'love', 感动: 'love', 得意: 'smug', 无语: 'speechless',
    哭: 'cry', 大哭: 'cry', 震惊: 'shock', 累: 'tired', 困: 'tired',
    调皮: 'tease', 捣蛋: 'tease', 饿: 'hungry', 馋: 'hungry', 骄傲: 'proud', 加油: 'proud'
  };
  const EMOJI = {
    happy: '😊', shy: '😳', angry: '😤', sad: '🥺', surprise: '😮', think: '🤔', normal: '',
    love: '🥰', smug: '😏', speechless: '😑', cry: '😭', shock: '😱', tired: '😪', tease: '😜',
    hungry: '🤤', proud: '💪'
  };
  // [emo:xxx] / [emo：xxx] / [xxx]（英文或中文，最多 12 个字）
  const TAG = /\[\s*(?:emo\s*[:：]\s*)?([A-Za-z_]{2,16}|[一-龥]{1,6})\s*\]/g;
  const OTHER = /\[remind\s*[:：][^\]]*\]/gi;

  function normalize(word, known) {
    if (!word) return null;
    const w = String(word).trim().toLowerCase();
    if (known.includes(w)) return w;
    const s = SYNONYMS[w] || SYNONYMS[word];
    return s && known.includes(s) ? s : null;
  }
  // 是不是情绪标签：带 emo: 前缀的一定是；不带前缀的必须是认识的情绪词（避免误删 [1]、[链接] 之类）
  function emotionOf(match, word, known) {
    const n = normalize(word, known);
    if (n) return n;
    return /emo\s*[:：]/i.test(match) ? 'normal' : null;
  }
  function first(text, known) {
    TAG.lastIndex = 0;
    let m;
    while ((m = TAG.exec(String(text || '')))) { const e = normalize(m[1], known); if (e) return e; }   // 不认识的 [emo:xxx] 交给关键词兜底
    return null;
  }
  // 气泡显示：标签 → emoji；流式输出时末尾还没写完的 “[emo:sm” 先藏起来
  function display(text, known, partial) {
    let t = String(text || '').replace(OTHER, '');
    t = t.replace(TAG, (m0, w) => { const e = emotionOf(m0, w, known); return e ? (EMOJI[e] || '') : m0; });
    if (partial) {
      const i = t.lastIndexOf('[');
      if (i >= 0 && t.indexOf(']', i) < 0 && t.length - i < 24) t = t.slice(0, i);
    }
    return t.replace(/^\s+/, '');
  }
  // 存进记忆：标签整个去掉
  function strip(text, known) {
    return String(text || '').replace(OTHER, '').replace(TAG, (m0, w) => (emotionOf(m0, w, known) ? '' : m0)).replace(/\s{2,}/g, ' ').trim();
  }
  return { SYNONYMS, EMOJI, TAG, normalize, first, display, strip };
});
