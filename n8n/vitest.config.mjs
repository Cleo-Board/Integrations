import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		include: ['test/**/*.test.ts'],
		// The live test runs only when both are set. Tests read them with inject(), so no test touches process.env.
		provide: {
			cleoboardAddress: process.env.CLEOBOARD_ADDRESS ?? '',
			cleoboardToken: process.env.CLEOBOARD_TOKEN ?? '',
			cleoboardTeam: process.env.CLEOBOARD_TEAM ?? '',
		},
	},
});
