Feature: Census

  @smoke
  Scenario: The census home shows the coverage of each dimension and opens a workspace
    When I visit the census home
    Then the page has a main heading "Census"
    And the coverage shows a value for each dimension
    When I open a workspace from the home
    Then the workspace page has its name as the main heading

  @smoke
  Scenario: A workspace's farthest tile opens its shot on the census's own console
    When I visit the census page of "@gate/ui"
    And I read the first variant the tile distances list
    And I open that variant's shot
    Then the console the census is paired with shows that variant's shot from the baselines
