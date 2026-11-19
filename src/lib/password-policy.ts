export const passwordHint = 'Almeno 6 caratteri, una lettera maiuscola e un carattere speciale (ad esempio !, @ o #).'
const passwordRule = /^(?=.*\p{Lu})(?=.*[\p{P}\p{S}]).{6,}$/u

export const passwordInput = {
  minLength: 6,
  maxLength: 256,
  pattern: passwordRule.source,
  title: passwordHint,
  autoComplete: 'new-password',
}

export function validPassword(password: string) {
  return password.length <= passwordInput.maxLength && passwordRule.test(password)
}
