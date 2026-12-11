// storeSettings.ts reads import.meta.env, which ts-jest cannot compile to CommonJS.
module.exports = {
	devtoolsSettings: {
		enabled: false,
	},
};
