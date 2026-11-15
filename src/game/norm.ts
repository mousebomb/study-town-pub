/** 答案归一化：去空格、逗号、括号、度号、前导零 */
export function norm(v: string | number): string {
  return String(v)
    .replace(/[\s,，]/g, '')
    .replace(/[（）()]/g, '')
    .replace(/[°度]/g, '')
    .replace(/^0+(?=\d)/, '')
}

/** 判断作答是否正确 */
export function isCorrect(input: string, answer: string): boolean {
  return norm(input) === norm(answer)
}
