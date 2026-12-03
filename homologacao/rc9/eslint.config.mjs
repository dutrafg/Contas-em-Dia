// Regras de segurança sintática aplicadas às fontes e aos scripts do checkpoint.
export default [{
  ignores: ['dist/**', 'browser-results/**']
}, {
  files: ['src/**/*.js', 'public/*.js', 'tests/**/*.cjs', 'scripts/**/*.cjs'],
  languageOptions: {ecmaVersion: 'latest', sourceType: 'script'},
  rules: {
    'no-dupe-args': 'error',
    'no-dupe-keys': 'error',
    'no-unreachable': 'error',
    'no-unsafe-finally': 'error',
    'no-func-assign': 'error'
  }
}];
