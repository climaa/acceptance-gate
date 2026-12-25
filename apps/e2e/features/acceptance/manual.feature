Feature: The manual's tour
  As someone new to the visual-diff console
  I want the manual's tour to take me into the console one step at a time,
  read or played, so I can try each thing it describes and see what proves it works.

  @smoke
  Scenario: The cover opens the tour
    When I open the manual's cover
    And I follow "Read it" on its tour card
    Then I am on the manual's tour
    And every step of the tour is there to read
    And no player is shown

  @smoke
  Scenario: Every step shows its still with numbered callouts
    When I open the manual's tour
    Then every step of the tour shows its still
    And every still carries numbered callouts
    And under every still the same numbers are listed, each with its label

  Scenario: A step's still follows the page's theme
    When I open the manual's tour
    Then every step of the tour shows its light still
    When I switch to the dark theme
    Then every step of the tour shows its dark still

  Scenario: Every step of the tour shows its scenario and links into the console
    When I open the manual's tour
    Then every step of the tour names the acceptance scenario behind it
    And every step of the tour links into the console

  Scenario: An address with a step opens the player there, paused
    When I open the manual's tour at step 3
    Then the player shows step 3
    And the player is paused
    When the tour's full running time passes
    Then the player shows step 3

  Scenario: Opening the tour never plays it until asked
    When I open the manual's tour
    Then no player is shown
    When I press "Play the tour"
    Then the player shows step 1
    And the player is playing
    And the address carries step 1
    When the first step has played through
    Then the player shows step 2
    And the address carries step 2

  @desktop
  Scenario: Playback is driven from the keyboard alone
    When I open the manual's tour
    And I reach "Play the tour" with the keyboard and press Enter
    Then the player is playing
    When I reach "Pause" with the keyboard and press Enter
    Then the player is paused
    When the tour's full running time passes
    Then the player shows step 1
    When I reach "Next step" with the keyboard and press Enter
    Then the player shows step 2
    And the address carries step 2
    When I reach "Previous step" with the keyboard and press Enter
    Then the player shows step 1

  Scenario: With reduced motion, playback shows the whole step and waits
    Given I have asked for reduced motion
    When I open the manual's tour
    And I press "Play the tour"
    Then the player shows step 1 with every callout of its still at once
    When the tour's full running time passes
    Then the player shows step 1 on its first callout

  @smoke
  Scenario: The manual's pages answer, and an unknown address does not
    When I request each of these manual addresses:
      | address  |
      | /console |
      | /report  |
      | /sample  |
      | /start   |
    Then each of them answers 200
    When I request a manual address under no route
    Then the response status is 404
