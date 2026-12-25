# A comment the manual never shows.
@console @wip
Feature: Tabled subject
  A feature description, which is the author's note and not a requirement.

  Scenario: A step that carries data
    A scenario description, dropped the same way.

    Given these screenshot sets
      | label           | branch     | stories |
      | main-2026-08-24 | feat/links | 154     |
      | main-2026-08-17 | main       | 106     |
    # A comment between steps.
    When I visit the console
    Then I see each screenshot set with its branch, story count and size
