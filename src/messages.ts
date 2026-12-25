import { tsgwPlugin } from "../plugin.ts";

const labels = {
	title: "砼砼的AI网关",
	details: "查看网关配置",
	edit: "管理模型过滤",
	key: "网关 API 密钥",
	failed: "无法获取模型目录，请检查地址、密钥和网络。",
	conflict: "过滤规则已由其他页面修改，请重新加载最新规则。",
	changed: "网关凭据已变更，请重新操作。",
	invalid: "请使用有效的网关地址和密钥。重新登录时地址必须保持一致。",
};
export const messages = tsgwPlugin.messages({ en: labels, de: labels });
