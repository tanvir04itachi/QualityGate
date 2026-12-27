import core from 'eslint-config-next/core-web-vitals';
import typescript from 'eslint-config-next/typescript';
export default [...core,...typescript,{ignores:['.next/**','next-env.d.ts']},{rules:{'@typescript-eslint/no-explicit-any':'off','react-hooks/set-state-in-effect':'off'}}];
