import { ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { inr } from '../utils/format.js';

export function Chart({ data = [], type = 'line', money = true, height = 220 }) {
  const fmt = (v) => (money ? inr(v) : v);
  const axis = { tick: { fontSize: 11, fill: '#64748b' }, tickLine: false, axisLine: false };
  const common = [
    <CartesianGrid key="g" stroke="#eef2f7" vertical={false} />,
    <XAxis key="x" dataKey="label" {...axis} />,
    <YAxis key="y" width={46} allowDecimals={false} {...axis} tickFormatter={(v) => (v >= 1000 ? `${v / 1000}k` : v)} />,
    <Tooltip key="t" formatter={(v) => [fmt(v), money ? 'Amount' : 'Count']} />,
  ];
  return (
    <ResponsiveContainer width="100%" height={height}>
      {type === 'bar'
        ? <BarChart data={data}>{common}<Bar dataKey="value" fill="#0b57e3" radius={[4, 4, 0, 0]} maxBarSize={28} /></BarChart>
        : <LineChart data={data}>{common}<Line type="monotone" dataKey="value" stroke="#0b57e3" strokeWidth={2.5} dot={{ r: 3, fill: '#0b57e3' }} /></LineChart>}
    </ResponsiveContainer>
  );
}
export const ChartCard = ({ heading, ...props }) => <div className="card"><h3 className="mb-3 text-sm font-bold">{heading}</h3><Chart {...props} /></div>;
