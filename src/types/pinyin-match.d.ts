declare module 'pinyin-match' {
  interface PinyinMatchModule {
    match(input: string, keys: string): [number, number] | false;
  }
  const PinyinMatch: PinyinMatchModule;
  export default PinyinMatch;
}
