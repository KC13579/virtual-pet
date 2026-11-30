// 桌宠的台词（{name} 会替换成猫咪的名字）
export const LINES = {
  pat: ['呼噜呼噜～', '再摸摸嘛～', '好舒服喵～', '喜欢你！'],
  poke: ['喵？', '痒痒的！', '干嘛戳我～', '喵呜！'],
  angry: ['哼！不理你了！', '戳太多下啦 💢', '{name}生气了！…才没有'],
  calmDown: ['好啦好啦，原谅你了～'],
  meal: ['开饭啦～', '香香的饭饭！', '{name}要吃饭啦'],
  snack_fish: ['小鱼干！最喜欢了！', '咔嚓咔嚓～好香'],
  snack_stick: ['猫条！舔舔舔～', '是猫条！谢谢你！'],
  snack_cookie: ['小饼干～咔嚓咔嚓', '甜甜的！'],
  full: ['吃不下啦～肚子圆滚滚了', '饱饱的，等会儿再吃～'],
  drinkNudge: ['{name}喝水啦，你也喝一口吧～', '咕嘟咕嘟～你也要多喝水哦'],
  drink: ['咕嘟咕嘟～'],
  bye: ['拜拜～要想我哦', '下次见喵～'],
  hello: ['我是{name}，请多指教～'],
  wake: ['唔…睡醒啦', '哈啊～早呀'],
  dnd: ['{name}不打扰你啦～想我了就点{way}'],
  back: ['我回来啦！', '找到你啦～'],
};

export function pick(list: string[], name: string, address = '你') {
  return (list[Math.floor(Math.random() * list.length)] ?? '')
    .replace(/\{(name|address)\}/g, (_, key: string) => key === 'name' ? name : address);
}
