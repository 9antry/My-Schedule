// 공용 스켈레톤 블록(P9 "화면"). 라이브러리 없이 CSS로 그린다.
import './skeleton.css';

/**
 * 회색 자리 표시 블록.
 * @param {{ shape?: 'line' | 'box' | 'circle', width?: string | number, height?: string | number, className?: string }} props
 * @returns {import('react').JSX.Element}
 */
export function Skeleton({ shape = 'line', width, height, className = '' }) {
  return <span className={`sk sk-${shape} ${className}`.trim()} style={{ width, height }} />;
}

const LINE_WIDTHS = ['72%', '55%', '64%', '48%', '60%'];

/**
 * 일정 목록 한 줄과 같은 높이의 자리 표시를 N줄 그린다.
 * @param {{ rows?: number, label?: string }} props
 * @returns {import('react').JSX.Element}
 */
export function SkeletonList({ rows = 5, label = '불러오는 중' }) {
  return (
    <ul className="rows" aria-label={label} data-testid="skeleton">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="sk-row" aria-hidden="true">
          <Skeleton shape="box" />
          <Skeleton width={LINE_WIDTHS[i % LINE_WIDTHS.length]} />
          <Skeleton />
          <Skeleton />
        </li>
      ))}
    </ul>
  );
}
