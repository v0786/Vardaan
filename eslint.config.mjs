import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
    { ignores: ['dist', 'node_modules'] },
    { ...js.configs.recommended, files: ['src/**/*.ts', 'server/**/*.ts', 'api/**/*.ts', 'src/**/*.tsx'] },
    ...tseslint.configs.recommended.map((config) => ({
        ...config, files: ['src/**/*.ts', 'src/**/*.tsx', 'server/**/*.ts', 'api/**/*.ts'],
    })),
);
