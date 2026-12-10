import { addMonths, monthName } from './format.js';

export default function MonthPicker({ value, onChange }) {
  return (
    <div className="month-picker">
      <button type="button" className="icon-btn" onClick={() => onChange(addMonths(value, -1))} aria-label="Mes anterior">‹</button>
      <span>{monthName(value)}</span>
      <button type="button" className="icon-btn" onClick={() => onChange(addMonths(value, 1))} aria-label="Mes siguiente">›</button>
    </div>
  );
}
