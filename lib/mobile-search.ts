/** SQLite lower() covers ASCII only; fold Greek bank descriptions without a native UDF. */
export function normaliseMobileSearch(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('el-GR').replaceAll('ς','σ');
}
export function mobileDescriptionExpression(): string {
  let expression = 'lower(t.description)';
  const characters = 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩΆΈΉΊΌΎΏάέήίόύώΐΰΪΫϊϋς\u0301\u0308\u0342';
  for (const character of characters) {
    const replacement = normaliseMobileSearch(character);
    if (character !== replacement) expression = `replace(${expression},'${character}','${replacement}')`;
  }
  return expression;
}
