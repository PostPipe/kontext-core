import React from 'react';

interface LogoProps {
  width?: number;
  height?: number;
  className?: string;
  style?: React.CSSProperties;
}

export const Logo: React.FC<LogoProps> = ({ width = 36, height = 36, className = '', style }) => {
  return (
    <svg
      version="1.2"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={width}
      height={height}
      className={className}
      style={{ display: 'block', ...style }}
    >
      <style>{`
        .logo-s0 { fill: var(--logo-neutral, #FFFFFF); transition: fill var(--transition-base, 250ms ease); }
        .logo-s1 { fill: #ff0000; }
        .logo-s2 { fill: #5aff00; }
        .logo-s3 { fill: #ff00f0; }
        .logo-s4 { fill: #0600ff; }
      `}</style>
      <g id="Folder 4">
        <path id="Shape 4" fillRule="evenodd" className="logo-s0" d="m273 134v34h-34v-34z" />
        <path id="Shape 4 copy 12" fillRule="evenodd" className="logo-s1" d="m273 64v34h-34v-34z" />
        <path id="Shape 4 copy 8" fillRule="evenodd" className="logo-s2" d="m393 155v34h-34v-34z" />
        <path id="Shape 4 copy" fillRule="evenodd" className="logo-s0" d="m273 205v34h-34v-34z" />
        <path id="Shape 4 copy 4" fillRule="evenodd" className="logo-s0" d="m213 215v34h-34v-34z" />
        <path id="Shape 4 copy 5" fillRule="evenodd" className="logo-s0" d="m213 265v34h-34v-34z" />
        <path id="Shape 4 copy 6" fillRule="evenodd" className="logo-s0" d="m333 215v34h-34v-34z" />
        <path id="Shape 4 copy 7" fillRule="evenodd" className="logo-s0" d="m333 265v34h-34v-34z" />
        <path id="Shape 4 copy 2" fillRule="evenodd" className="logo-s3" d="m273 275v34h-34v-34z" />
        <path id="Shape 4 copy 3" fillRule="evenodd" className="logo-s0" d="m273 345v34h-34v-34z" />
        <path id="Shape 4 copy 9" fillRule="evenodd" className="logo-s4" d="m393 325v34h-34v-34z" />
        <path id="Shape 4 copy 10" fillRule="evenodd" className="logo-s0" d="m153 155v34h-34v-34z" />
        <path id="Shape 4 copy 11" fillRule="evenodd" className="logo-s0" d="m153 325v34h-34v-34z" />
      </g>
    </svg>
  );
};
