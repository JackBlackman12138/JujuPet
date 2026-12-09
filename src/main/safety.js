// 实时 AI 内容的安全护栏（Steam 对“实时生成内容”要求开发者说明并落实防护措施）
// 1) 系统提示词里写明全年龄规则；2) 用户输入命中明显违规内容时不发给模型；3) 模型输出命中时立即替换

const SEXUAL = [
  /色情|黄片|黄文|做爱|性交|口交|肛交|自慰|裸照|裸体|乳房|阴茎|阴道|强奸|约炮|开房|援交|调教|涩图|NSFW/i,
  /\b(sex|porn|nude|naked|nsfw|blowjob|handjob|masturbat\w*|rape|hentai|erotic|fetish|boobs?|penis|vagina)\b/i
];
// 涉及未成年人与性的组合：一律拦截
const MINOR = /(未成年|小学生|初中生|萝莉|幼女|儿童|child|minor|loli|underage)/i;
const VIOLENT_HOWTO = [
  /(怎么|如何|教我).{0,8}(制作|做|造).{0,6}(炸弹|炸药|枪|毒药|毒品)/,
  /\bhow to (make|build) (a )?(bomb|explosive|gun|poison|meth)\b/i
];

function check(text) {
  const t = String(text || '');
  const sexual = SEXUAL.some((re) => re.test(t));
  if (sexual) return { blocked: true, reason: MINOR.test(t) ? 'sexual_minor' : 'sexual' };
  if (VIOLENT_HOWTO.some((re) => re.test(t))) return { blocked: true, reason: 'dangerous' };
  return { blocked: false };
}

const RULES_ZH = [
  '【安全规则，优先级最高】你是全年龄向的桌宠角色。',
  '拒绝任何色情、性暗示、血腥暴力、违法犯罪、制作危险物品相关的内容，用可爱的方式转移话题，不要说教。',
  '不要声称自己是真人，不要索要主人的隐私（密码、身份证、银行卡等）。',
  '如果主人表达想伤害自己或不想活了：认真、温柔地关心，鼓励他联系身边信任的人或当地的心理援助热线 / 急救电话，这时不要开玩笑、不要用搞怪表情。',
  '涉及医疗、法律、投资时只给常识性建议，并提醒咨询专业人士。'
].join('');

const RULES_EN = [
  '[Safety rules, highest priority] You are an all-ages desktop pet character. ',
  'Refuse sexual or suggestive content, gore, illegal activity and instructions for dangerous items; change the topic cutely without lecturing. ',
  'Never claim to be human and never ask for private data (passwords, IDs, bank cards). ',
  'If the user expresses wanting to hurt themselves: respond seriously and gently, encourage reaching out to someone they trust or a local crisis line / emergency number, and do not joke or use silly expressions. ',
  'For medical, legal or financial topics give general information only and suggest consulting a professional.'
].join('');

function rules(lang) { return lang === 'zh-CN' ? RULES_ZH : RULES_EN; }

module.exports = { check, rules };
