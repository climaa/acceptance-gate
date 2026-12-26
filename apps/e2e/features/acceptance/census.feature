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

  Scenario: A dimension opened from the home shows its own coverage and gaps
    When I visit the census home
    And I open the dimension "Visual"
    Then the page has a main heading "Visual"
    And the coverage shows a value for "Visual" alone
    And the gaps listed are as many as the home counted for "Visual"

  Scenario: A category keeps its filter when a dimension is opened within it
    When I visit the census page of "@gate/ui"
    And I open its category from the breadcrumb
    Then the page has a main heading "packages"
    When I open the dimension "Code"
    Then the page has a main heading "Code · packages"

  Scenario Outline: <card> accounts for every finding of a kind, with prompts to address them
    When I visit the census home
    And I open the dimension "Health"
    And I open the "<card>" card
    Then the page has a main heading "<card>"
    When I open the first kind that has findings
    Then the kind is the page's main heading
    And its priorities add up to the findings the kind counted
    And each priority with findings offers one prompt for all of them

    Examples:
      | card           |
      | Dead code      |
      | Styling health |

  @desktop
  Scenario: Census keeps its layout in half a window
    When I open these census pages in windows 768, 960 and 1120 pixels wide:
      | page       |
      | Overview   |
      | @gate/blog |
    Then none of them is wider than its window
    And their breadcrumbs stay clear of the search
    And their cards stay clear of each other
    And their tables leave the first column room for a name
