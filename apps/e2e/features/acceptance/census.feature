Feature: Census

  Scenario: The census home shows the coverage of each dimension and opens a workspace
    When I visit the census home
    Then the page has a main heading "Census"
    And the coverage shows a value for each dimension
    When I open a workspace from the home
    Then the workspace page has its name as the main heading
