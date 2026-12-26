const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })

export const inr = value => currency.format(Number(value || 0))
