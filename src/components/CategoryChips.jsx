import React from 'react';
import { Compass } from 'lucide-react';
import { CATEGORIES } from '../data/mockData';

export default function CategoryChips({ activeCategory, onSelectCategory }) {
  return (
    <div className="category-chips-container">
      <button 
        className={`category-chip ${activeCategory === 'Explore' ? 'active' : ''}`}
        onClick={() => onSelectCategory('Explore')}
        style={{ display: 'flex', alignItems: 'center', gap: '5px' }}
      >
        <Compass size={16} />
        <span>Explore</span>
      </button>

      {CATEGORIES.map((cat) => (
        <button
          key={cat}
          className={`category-chip ${activeCategory === cat ? 'active' : ''}`}
          onClick={() => onSelectCategory(cat)}
        >
          {cat}
        </button>
      ))}
    </div>
  );
}
