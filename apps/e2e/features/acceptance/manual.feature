Feature: The manual's tour
  As someone new to the visual-diff console
  I want the manual's tour to take me into the console one step at a time
  so I can try each thing it describes and see what proves it works.

  Scenario: Every step of the tour shows its scenario and links into the console
    When I open the manual's tour
    Then every step of the tour names the acceptance scenario behind it
    And every step of the tour links into the console
