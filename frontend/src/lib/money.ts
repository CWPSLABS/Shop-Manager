const fmt = new Intl.NumberFormat("en-GH", { style: "currency", currency: "GHS" })

export const formatMoney = (pesewas: number) => fmt.format(pesewas / 100)