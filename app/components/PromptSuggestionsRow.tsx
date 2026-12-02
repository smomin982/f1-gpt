'use client'

import { useState, useEffect, useMemo } from 'react'

interface PromptSuggestion {
  id: string
  text: string
  emoji: string
  description: string
  category: 'drivers' | 'teams' | 'races' | 'stats' | 'history' | 'rules'
  keywords: string[]
}

interface PromptSuggestionsRowProps {
  onSuggestionSelect: (prompt: string) => void
}

const PromptSuggestionsRow: React.FC<PromptSuggestionsRowProps> = ({ onSuggestionSelect }) => {
  const [hoveredSuggestion, setHoveredSuggestion] = useState<string | null>(null)
  const [selectedCategory, setSelectedCategory] = useState<string>('all')
  const [currentSuggestions, setCurrentSuggestions] = useState<PromptSuggestion[]>([])
  const [isClient, setIsClient] = useState(false)

  const allPromptSuggestions: PromptSuggestion[] = useMemo(() => [
    {
      id: '1',
      text: "Which seasons did Lewis Hamilton win the F1 title?",
      emoji: "🏆",
      description: "Hamilton’s seven championship seasons",
      category: 'drivers',
      keywords: ['Hamilton', 'titles', 'history']
    },
    {
      id: '2', 
      text: "Who won the 2023 Constructors’ Championship?",
      emoji: "🏎️",
      description: "The 2023 team standings",
      category: 'teams',
      keywords: ['constructors', 'standings', '2023']
    },
    {
      id: '3',
      text: "Where was the first Formula 1 World Championship race held?",
      emoji: "🏁",
      description: "The opening round of the 1950 season",
      category: 'races',
      keywords: ['Silverstone', '1950', 'race']
    },
    {
      id: '4',
      text: "Which F1 titles did Max Verstappen win from 2021 to 2024?",
      emoji: "🔄",
      description: "Verstappen’s four consecutive titles",
      category: 'drivers',
      keywords: ['Verstappen', 'championship', '2024']
    },
    {
      id: '5',
      text: "What was the fastest lap at the 2019 British Grand Prix?",
      emoji: "⚡",
      description: "The fastest race lap at Silverstone in 2019",
      category: 'stats',
      keywords: ['fastest', 'lap', '2019']
    },
    {
      id: '6',
      text: "How did DRS work in the 2024 F1 season?",
      emoji: "📋",
      description: "The 2024 drag reduction rules",
      category: 'rules',
      keywords: ['DRS', 'rules', '2024']
    },
    {
      id: '7',
      text: "What happened at the 1950 British Grand Prix?",
      emoji: "🗺️",
      description: "Silverstone’s first championship race",
      category: 'races',
      keywords: ['Silverstone', 'Farina', '1950']
    },
    {
      id: '8',
      text: "Who won the Drivers’ Championship in 2023?",
      emoji: "📊",
      description: "The 2023 drivers’ standings",
      category: 'stats',
      keywords: ['drivers', 'standings', '2023']
    },
    {
      id: '9',
      text: "How did the Formula 1 World Championship begin in 1950?",
      emoji: "📚",
      description: "Historical moments and legendary drivers",
      category: 'history',
      keywords: ['history', 'legends', 'past', 'classic']
    },
    {
      id: '10',
      text: "Where did Mercedes finish in the 2023 Constructors’ Championship?",
      emoji: "🏭",
      description: "Mercedes’ 2023 championship result",
      category: 'teams',
      keywords: ['Mercedes', 'standings', '2023']
    }
  ], [])

  const categories = [
    { id: 'all', label: 'All Topics', emoji: '🌟' },
    { id: 'drivers', label: 'Drivers', emoji: '👨‍🏎️' },
    { id: 'teams', label: 'Teams', emoji: '🏎️' },
    { id: 'races', label: 'Races', emoji: '🏁' },
    { id: 'stats', label: 'Statistics', emoji: '📊' },
    { id: 'history', label: 'History', emoji: '📚' },
    { id: 'rules', label: 'Rules', emoji: '📋' }
  ]

  // Set client-side flag after hydration
  useEffect(() => {
    setIsClient(true)
  }, [])

  // Update suggestions when category changes or client loads
  useEffect(() => {
    if (selectedCategory === 'all') {
      if (isClient) {
        // Only randomize on client-side after hydration
        const shuffled = [...allPromptSuggestions].sort(() => 0.5 - Math.random())
        setCurrentSuggestions(shuffled.slice(0, 5))
      } else {
        // Use deterministic order for SSR
        setCurrentSuggestions(allPromptSuggestions.slice(0, 5))
      }
    } else {
      // Show all suggestions from selected category
      const filtered = allPromptSuggestions.filter(
        suggestion => suggestion.category === selectedCategory
      )
      setCurrentSuggestions(filtered)
    }
  }, [selectedCategory, allPromptSuggestions, isClient])

  const handleSuggestionClick = (suggestion: PromptSuggestion) => {
    onSuggestionSelect(suggestion.text)
  }

  const handleCategoryChange = (categoryId: string) => {
    setSelectedCategory(categoryId)
  }

  return (
    <div className="prompt-suggestions-container">
      <div className="suggestions-header">
        <h3>Quick Start Suggestions</h3>
        <p>Click on any suggestion below to begin your F1 conversation</p>
      </div>

      {/* Category Filter */}
      <div className="category-filter">
        {categories.map((category) => (
          <button
            key={category.id}
            className={`category-btn ${selectedCategory === category.id ? 'active' : ''}`}
            onClick={() => handleCategoryChange(category.id)}
          >
            <span className="category-emoji">{category.emoji}</span>
            <span className="category-label">{category.label}</span>
          </button>
        ))}
      </div>
      
      <div className="prompt-suggestions-grid">
        {currentSuggestions.map((suggestion) => (
          <button
            key={suggestion.id}
            className={`suggestion-card ${hoveredSuggestion === suggestion.id ? 'hovered' : ''}`}
            onClick={() => handleSuggestionClick(suggestion)}
            onMouseEnter={() => setHoveredSuggestion(suggestion.id)}
            onMouseLeave={() => setHoveredSuggestion(null)}
            aria-label={`Ask: ${suggestion.text}`}
          >
            <div className="suggestion-emoji">{suggestion.emoji}</div>
            <div className="suggestion-content">
              <div className="suggestion-text">{suggestion.text}</div>
              <div className="suggestion-description">{suggestion.description}</div>
              <div className="suggestion-keywords">
                {suggestion.keywords.map((keyword, index) => (
                  <span key={index} className="keyword-tag">#{keyword}</span>
                ))}
              </div>
            </div>
            <div className="suggestion-category">{suggestion.category}</div>
          </button>
        ))}
      </div>

      <div className="suggestions-footer">
        <span className="tip-text">💡 Pro tip: Use category filters to find specific topics or explore random suggestions</span>
      </div>
    </div>
  )
}

export default PromptSuggestionsRow
