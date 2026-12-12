declare module '*.sql' {
  const sql: string;
  export default sql;
}

declare module '*.yaml' {
  const text: string;
  export default text;
}

declare module '*.txt' {
  const text: string;
  export default text;
}
