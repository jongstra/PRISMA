// A count with its noun, for the texts of the tooltips and hints: '1 group', '3 groups', '0 groups'.

export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
