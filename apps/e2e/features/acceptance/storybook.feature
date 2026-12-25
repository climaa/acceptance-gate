Feature: Storybook's themes
  As someone reading the design system's components
  I want a story's address to choose the theme it is drawn in
  so a link I share shows the component the way I saw it.

  @smoke
  Scenario: A story's address chooses its theme
    When I open a story in the dark theme from its address
    Then the story is drawn in the dark theme
    When I open the same story without a theme in its address
    Then the story is drawn in the light theme
